//! Pure resolution logic, kept free of account types so it can be unit tested
//! off-chain and audited in one place.

/// Pyth receiver program that owns `PriceUpdateV2` accounts (devnet and mainnet).
pub const PYTH_RECEIVER: [u8; 32] = [
    // rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ
    12, 183, 250, 187, 82, 247, 166, 72, 187, 91, 49, 125, 154, 1, 139, 144, 87, 203, 2, 71, 116,
    250, 254, 1, 230, 196, 223, 152, 204, 56, 88, 129,
];

/// sha256("account:PriceUpdateV2")[..8]
pub const PRICE_UPDATE_V2_DISC: [u8; 8] = [34, 241, 35, 99, 157, 126, 244, 205];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PythPrice {
    pub feed_id: [u8; 32],
    pub price: i64,
    pub conf: u64,
    pub expo: i32,
    pub publish_time: i64,
    pub prev_publish_time: i64,
    pub posted_slot: u64,
}

/// New-style (evidence flow) markets can be finalized this long after the end of the settlement
/// window. The delay lets an honest watcher still submit an earlier in-window update: the
/// devnet push feed overwrites its account about every 40 s, so 60 s covers one more push.
pub const FINALIZE_DELAY_SECS: i64 = 60;

/// Unsettled markets with no valid in-window evidence may be voided this long after the window closes.
pub const VOID_DELAY_SECS: i64 = FINALIZE_DELAY_SECS;

/// Marker for "this sub-score has no sourced data" in an anchored v2+ score.
pub const NA_SUBSCORE: u16 = u16::MAX;

/// Earliest wins: `new` replaces `best` only if nothing was recorded yet (`best == 0`) or `new`
/// was published strictly earlier. Equal publish times keep the incumbent.
pub fn is_earlier(best: i64, new: i64) -> bool {
    best == 0 || new < best
}

/// Earliest unix time at which a market with this window may be finalized.
pub fn finalize_after(end_ts: i64, window_secs: u32) -> Option<i64> {
    end_ts.checked_add(window_secs as i64)?.checked_add(FINALIZE_DELAY_SECS)
}

/// Earliest unix time at which a market with no submitted evidence may be voided.
pub fn void_after(end_ts: i64, window_secs: u32) -> Option<i64> {
    end_ts.checked_add(window_secs as i64)?.checked_add(VOID_DELAY_SECS)
}

/// Sub-scores are 0..=100. From method v2 on, `NA_SUBSCORE` marks a sub-score with no data, but at
/// least one sub-score must carry data.
pub fn subscores_valid(method_version: u16, subscores: &[u16]) -> bool {
    if subscores.iter().all(|s| *s <= 100) {
        return true;
    }
    method_version >= 2
        && subscores.iter().all(|s| *s <= 100 || *s == NA_SUBSCORE)
        && subscores.iter().any(|s| *s <= 100)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RuleError {
    NotPriceUpdate,
    NotFullyVerified,
    WrongFeed,
    BeforeWindow,
    AfterWindow,
    ConfidenceTooWide,
    NonPositivePrice,
    Overflow,
}

/// Decode a Pyth `PriceUpdateV2` account body.
///
/// Layout: disc[8] | write_authority[32] | verification_level (Borsh enum:
/// 0 = Partial{num_signatures: u8}, 1 = Full) | feed_id[32] | price i64 |
/// conf u64 | exponent i32 | publish_time i64 | prev_publish_time i64 |
/// ema_price i64 | ema_conf u64 | posted_slot u64.
/// Only fully verified updates are accepted.
pub fn decode_price_update(data: &[u8]) -> Result<PythPrice, RuleError> {
    if data.len() < 41 || data[..8] != PRICE_UPDATE_V2_DISC {
        return Err(RuleError::NotPriceUpdate);
    }
    let o = match data[40] {
        1 => 41,
        0 => return Err(RuleError::NotFullyVerified),
        _ => return Err(RuleError::NotPriceUpdate),
    };
    if data.len() < o + 32 + 8 + 8 + 4 + 8 + 8 + 8 + 8 + 8 {
        return Err(RuleError::NotPriceUpdate);
    }
    let rd8 = |at: usize| -> [u8; 8] { data[at..at + 8].try_into().unwrap() };
    let mut feed_id = [0u8; 32];
    feed_id.copy_from_slice(&data[o..o + 32]);
    let p = o + 32;
    let price = i64::from_le_bytes(rd8(p));
    let conf = u64::from_le_bytes(rd8(p + 8));
    let expo = i32::from_le_bytes(data[p + 16..p + 20].try_into().unwrap());
    let publish_time = i64::from_le_bytes(rd8(p + 20));
    let prev_publish_time = i64::from_le_bytes(rd8(p + 28));
    // ema_price, ema_conf
    let posted_slot = u64::from_le_bytes(rd8(p + 52));
    Ok(PythPrice { feed_id, price, conf, expo, publish_time, prev_publish_time, posted_slot })
}

/// The committed rule: YES iff the first acceptable price of `feed_id`
/// published in `[end_ts, end_ts + window_secs]` is strictly above
/// `strike * 10^strike_expo`, with confidence no wider than `max_conf_bps`
/// of the price. Otherwise NO.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PriceRule {
    pub feed_id: [u8; 32],
    pub strike: i64,
    pub strike_expo: i32,
    pub end_ts: i64,
    pub window_secs: u32,
    pub max_conf_bps: u16,
}

/// Returns `Ok(true)` for YES, `Ok(false)` for NO, or why the price is not
/// acceptable evidence under the rule.
pub fn evaluate(rule: &PriceRule, px: &PythPrice) -> Result<bool, RuleError> {
    if px.feed_id != rule.feed_id {
        return Err(RuleError::WrongFeed);
    }
    if px.publish_time < rule.end_ts {
        return Err(RuleError::BeforeWindow);
    }
    let close = rule
        .end_ts
        .checked_add(rule.window_secs as i64)
        .ok_or(RuleError::Overflow)?;
    if px.publish_time > close {
        return Err(RuleError::AfterWindow);
    }
    if px.price <= 0 {
        return Err(RuleError::NonPositivePrice);
    }
    // conf / price <= max_conf_bps / 10_000
    let lhs = (px.conf as u128) * 10_000;
    let rhs = (px.price as u128) * (rule.max_conf_bps as u128);
    if lhs > rhs {
        return Err(RuleError::ConfidenceTooWide);
    }
    Ok(cmp_scaled(px.price, px.expo, rule.strike, rule.strike_expo)? > 0)
}

/// Compare a * 10^ea with b * 10^eb exactly.
pub fn cmp_scaled(a: i64, ea: i32, b: i64, eb: i32) -> Result<i8, RuleError> {
    let (mut x, mut y) = (a as i128, b as i128);
    let e = ea.min(eb);
    let up = |v: i128, by: i32| -> Result<i128, RuleError> {
        if by > 30 {
            return Err(RuleError::Overflow);
        }
        v.checked_mul(10i128.pow(by as u32)).ok_or(RuleError::Overflow)
    };
    x = up(x, ea - e)?;
    y = up(y, eb - e)?;
    Ok(match x.cmp(&y) {
        core::cmp::Ordering::Greater => 1,
        core::cmp::Ordering::Equal => 0,
        core::cmp::Ordering::Less => -1,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const FEED: [u8; 32] = [7u8; 32];

    fn rule() -> PriceRule {
        PriceRule { feed_id: FEED, strike: 5_500, strike_expo: -2, end_ts: 1_000, window_secs: 120, max_conf_bps: 100 }
    }
    fn px(price: i64, conf: u64, t: i64) -> PythPrice {
        PythPrice { feed_id: FEED, price, conf, expo: -8, publish_time: t, prev_publish_time: t - 1, posted_slot: 9 }
    }
    fn encode(level: &[u8], p: &PythPrice) -> Vec<u8> {
        let mut v = PRICE_UPDATE_V2_DISC.to_vec();
        v.extend_from_slice(&[1u8; 32]);
        v.extend_from_slice(level);
        v.extend_from_slice(&p.feed_id);
        v.extend_from_slice(&p.price.to_le_bytes());
        v.extend_from_slice(&p.conf.to_le_bytes());
        v.extend_from_slice(&p.expo.to_le_bytes());
        v.extend_from_slice(&p.publish_time.to_le_bytes());
        v.extend_from_slice(&p.prev_publish_time.to_le_bytes());
        v.extend_from_slice(&0i64.to_le_bytes());
        v.extend_from_slice(&0u64.to_le_bytes());
        v.extend_from_slice(&p.posted_slot.to_le_bytes());
        v
    }

    #[test]
    fn above_strike_is_yes_at_or_below_is_no() {
        assert_eq!(evaluate(&rule(), &px(5_500_000_001, 1, 1_000)), Ok(true));
        assert_eq!(evaluate(&rule(), &px(5_500_000_000, 1, 1_000)), Ok(false));
        assert_eq!(evaluate(&rule(), &px(5_400_000_000, 1, 1_120)), Ok(false));
    }

    #[test]
    fn window_is_enforced_both_sides() {
        assert_eq!(evaluate(&rule(), &px(6_000_000_000, 1, 999)), Err(RuleError::BeforeWindow));
        assert_eq!(evaluate(&rule(), &px(6_000_000_000, 1, 1_121)), Err(RuleError::AfterWindow));
    }

    #[test]
    fn wrong_feed_and_wide_confidence_are_refused() {
        let mut p = px(6_000_000_000, 1, 1_010);
        p.feed_id = [8u8; 32];
        assert_eq!(evaluate(&rule(), &p), Err(RuleError::WrongFeed));
        // 1% of 60.00 is 0.60 = 60_000_000 at expo -8; one more unit is too wide.
        assert_eq!(evaluate(&rule(), &px(6_000_000_000, 60_000_000, 1_010)), Ok(true));
        assert_eq!(evaluate(&rule(), &px(6_000_000_000, 60_000_001, 1_010)), Err(RuleError::ConfidenceTooWide));
    }

    #[test]
    fn decode_round_trip_and_partial_refused() {
        let p = px(5_456_747_209, 4_159_148, 1_796_483_615);
        assert_eq!(decode_price_update(&encode(&[1], &p)), Ok(p));
        assert_eq!(decode_price_update(&encode(&[0, 5], &p)), Err(RuleError::NotFullyVerified));
        let mut bad = encode(&[1], &p);
        bad[0] ^= 1;
        assert_eq!(decode_price_update(&bad), Err(RuleError::NotPriceUpdate));
        assert_eq!(decode_price_update(&encode(&[1], &p)[..60]), Err(RuleError::NotPriceUpdate));
    }

    #[test]
    fn scaled_compare_handles_mixed_exponents() {
        assert_eq!(cmp_scaled(5_500, -2, 55, 0), Ok(0));
        assert_eq!(cmp_scaled(5_456_747_209, -8, 5_457, -2), Ok(-1));
        assert_eq!(cmp_scaled(1, 0, 1, -40), Err(RuleError::Overflow));
    }

    #[test]
    fn earliest_wins_selection() {
        assert!(is_earlier(0, 1_040)); // nothing recorded yet
        assert!(is_earlier(1_040, 1_000)); // strictly earlier replaces
        assert!(!is_earlier(1_000, 1_040)); // a later update never replaces
        assert!(!is_earlier(1_000, 1_000)); // equal keeps the incumbent
    }

    #[test]
    fn decode_reads_prev_publish_time() {
        let p = px(5_456_747_209, 4_159_148, 1_796_483_615);
        assert_eq!(decode_price_update(&encode(&[1], &p)).unwrap().prev_publish_time, 1_796_483_614);
    }

    #[test]
    fn finalize_time_is_end_plus_window_plus_delay() {
        assert_eq!(finalize_after(1_000, 120), Some(1_000 + 120 + FINALIZE_DELAY_SECS));
        assert_eq!(finalize_after(i64::MAX, 1), None);
    }

    #[test]
    fn void_time_is_end_plus_window_plus_delay() {
        assert_eq!(void_after(1_000, 300), Some(1_000 + 300 + VOID_DELAY_SECS));
        assert_eq!(void_after(i64::MAX, 1), None);
    }

    #[test]
    fn na_subscores_only_from_v2_and_never_all() {
        assert!(subscores_valid(1, &[0, 50, 100, 7, 7]));
        assert!(!subscores_valid(1, &[0, 50, 100, 7, NA_SUBSCORE]));
        assert!(subscores_valid(2, &[0, NA_SUBSCORE, 100, NA_SUBSCORE, 7]));
        assert!(!subscores_valid(2, &[NA_SUBSCORE; 5]));
        assert!(!subscores_valid(2, &[101, 0, 0, 0, 0]));
        assert!(!subscores_valid(2, &[0, 0, 0, 0, 65534]));
    }

    #[test]
    fn pyth_receiver_constant_matches_base58() {
        // Guarded in the TS tests too; here just make sure it is not all zero.
        assert!(PYTH_RECEIVER.iter().any(|b| *b != 0));
    }
}
