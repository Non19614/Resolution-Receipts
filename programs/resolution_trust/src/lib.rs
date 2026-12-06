//! Resolution Trust program.
//!
//! * `create_market` commits a market's rules hash, sources hash and its
//!   machine-checkable Pyth rule before the event, then creates the pm-AMM
//!   market through CPI with this program's PDA as the pm-AMM authority, so
//!   nobody (including the creator) can resolve it by hand.
//! * `anchor_score` publishes a resolution-risk score with the hash of the
//!   exact inputs it was computed from, so anyone can recompute it.
//! * Markets created from M2 on settle by "earliest wins": `submit_evidence` accepts any fully
//!   verified Pyth update published inside the committed window and keeps the one with the earliest
//!   `publish_time`; `finalize` resolves the pm-AMM market by CPI once the window and a short
//!   delay have passed. A later update can never replace an earlier one.
//! * `resolve` is the legacy path for markets created before M2 (no evidence account): the first
//!   fully verified in-window update submitted settles the market. It refuses to run on a market
//!   that has an evidence account, so a new market cannot be settled by the weaker rule.
//!
//! There is no instruction that edits a committed record.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::{
    instruction::{AccountMeta, Instruction},
    program::invoke_signed,
};

pub mod rule;
use rule::{PriceRule, RuleError};

declare_id!("GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP");

/// PREDICT pm-AMM program (same id on devnet and mainnet).
pub const PM_AMM_ID: Pubkey = pubkey!("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
pub const PYTH_RECEIVER_ID: Pubkey = pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");

pub const AUTHORITY_SEED: &[u8] = b"authority";
pub const RECORD_SEED: &[u8] = b"record";
pub const SCORE_SEED: &[u8] = b"score";
pub const EVIDENCE_SEED: &[u8] = b"evidence";

/// pm-AMM instruction discriminators, from its published IDL.
const IX_INITIALIZE_MARKET: [u8; 8] = [35, 35, 189, 193, 155, 48, 170, 203];
const IX_RESOLVE_MARKET: [u8; 8] = [155, 23, 80, 173, 46, 74, 23, 239];
const IX_ACCRUE: [u8; 8] = [23, 76, 128, 149, 229, 247, 72, 228];

/// Offsets inside the pm-AMM `Market` account (after the 8-byte discriminator).
const PM_MARKET_AUTHORITY: usize = 8;
const PM_MARKET_ID: usize = 40;
const PM_MARKET_END_TS: usize = 8 + 32 + 8 + 32 * 4 + 8;

pub const OUTCOME_NONE: u8 = 0;
pub const OUTCOME_YES: u8 = 1;
pub const OUTCOME_NO: u8 = 2;
pub const OUTCOME_VOID: u8 = 3;

pub const SUBSCORES: usize = 5;

#[program]
pub mod resolution_trust {
    use super::*;

    #[allow(clippy::too_many_arguments)]
    pub fn create_market(
        ctx: Context<CreateMarket>,
        market_id: u64,
        end_ts: i64,
        name: String,
        initial_price_bps: u16,
        rules_hash: [u8; 32],
        sources_hash: [u8; 32],
        feed_id: [u8; 32],
        strike: i64,
        strike_expo: i32,
        window_secs: u32,
        max_conf_bps: u16,
    ) -> Result<()> {
        let now = Clock::get()?;
        require!(end_ts > now.unix_timestamp, RtError::EventAlreadyStarted);
        require!((10..=3_600).contains(&window_secs), RtError::BadWindow);
        require!((1..=1_000).contains(&max_conf_bps), RtError::BadConfidenceLimit);
        require!(strike > 0, RtError::BadStrike);
        require!(rules_hash != [0u8; 32] && sources_hash != [0u8; 32], RtError::EmptyHash);

        // Create the pm-AMM market with our PDA as its authority.
        let a = &ctx.accounts;
        let mut data = IX_INITIALIZE_MARKET.to_vec();
        data.extend_from_slice(&market_id.to_le_bytes());
        data.extend_from_slice(&end_ts.to_le_bytes());
        data.extend_from_slice(&(name.len() as u32).to_le_bytes());
        data.extend_from_slice(name.as_bytes());
        data.extend_from_slice(&initial_price_bps.to_le_bytes());
        let ix = Instruction {
            program_id: PM_AMM_ID,
            accounts: vec![
                AccountMeta::new(a.authority.key(), true),
                AccountMeta::new(a.pm_market.key(), false),
                AccountMeta::new_readonly(a.collateral_mint.key(), false),
                AccountMeta::new(a.yes_mint.key(), false),
                AccountMeta::new(a.no_mint.key(), false),
                AccountMeta::new(a.vault.key(), false),
                AccountMeta::new(a.yes_metadata.key(), false),
                AccountMeta::new(a.no_metadata.key(), false),
                AccountMeta::new_readonly(a.token_metadata_program.key(), false),
                AccountMeta::new_readonly(a.system_program.key(), false),
                AccountMeta::new_readonly(a.token_program.key(), false),
                AccountMeta::new_readonly(a.rent.key(), false),
            ],
            data,
        };
        let bump = ctx.bumps.authority;
        invoke_signed(
            &ix,
            &[
                a.authority.to_account_info(),
                a.pm_market.to_account_info(),
                a.collateral_mint.to_account_info(),
                a.yes_mint.to_account_info(),
                a.no_mint.to_account_info(),
                a.vault.to_account_info(),
                a.yes_metadata.to_account_info(),
                a.no_metadata.to_account_info(),
                a.token_metadata_program.to_account_info(),
                a.system_program.to_account_info(),
                a.token_program.to_account_info(),
                a.rent.to_account_info(),
            ],
            &[&[AUTHORITY_SEED, &[bump]]],
        )?;

        // Check what pm-AMM actually created matches what we commit to.
        {
            let d = a.pm_market.try_borrow_data()?;
            require!(d.len() > PM_MARKET_END_TS + 8, RtError::BadPmMarket);
            require!(d[PM_MARKET_AUTHORITY..PM_MARKET_AUTHORITY + 32] == a.authority.key().to_bytes(), RtError::BadPmMarket);
            require!(d[PM_MARKET_ID..PM_MARKET_ID + 8] == market_id.to_le_bytes(), RtError::BadPmMarket);
            require!(d[PM_MARKET_END_TS..PM_MARKET_END_TS + 8] == end_ts.to_le_bytes(), RtError::BadPmMarket);
        }

        let r = &mut ctx.accounts.record;
        r.creator = ctx.accounts.creator.key();
        r.pm_market = ctx.accounts.pm_market.key();
        r.market_id = market_id;
        r.rules_hash = rules_hash;
        r.sources_hash = sources_hash;
        r.feed_id = feed_id;
        r.strike = strike;
        r.strike_expo = strike_expo;
        r.end_ts = end_ts;
        r.window_secs = window_secs;
        r.max_conf_bps = max_conf_bps;
        r.committed_ts = now.unix_timestamp;
        r.committed_slot = now.slot;
        r.outcome = OUTCOME_NONE;
        r.bump = ctx.bumps.record;

        let e = &mut ctx.accounts.evidence;
        e.pm_market = ctx.accounts.pm_market.key();
        e.best_publish_time = 0;
        e.bump = ctx.bumps.evidence;

        emit!(RulesCommitted {
            record: r.key(),
            pm_market: r.pm_market,
            rules_hash,
            sources_hash,
            end_ts,
            committed_slot: now.slot,
        });
        Ok(())
    }

    pub fn anchor_score(
        ctx: Context<AnchorScore>,
        subject: [u8; 32],
        method_version: u16,
        score: u16,
        subscores: [u16; SUBSCORES],
        inputs_hash: [u8; 32],
    ) -> Result<()> {
        require!(score <= 100 && rule::subscores_valid(method_version, &subscores), RtError::ScoreOutOfRange);
        require!(inputs_hash != [0u8; 32], RtError::EmptyHash);
        let now = Clock::get()?;
        let s = &mut ctx.accounts.score;
        s.anchorer = ctx.accounts.anchorer.key();
        s.subject = subject;
        s.method_version = method_version;
        s.score = score;
        s.subscores = subscores;
        s.inputs_hash = inputs_hash;
        s.slot = now.slot;
        s.ts = now.unix_timestamp;
        s.count = s.count.saturating_add(1);
        s.bump = ctx.bumps.score;
        emit!(ScoreAnchored {
            anchorer: s.anchorer,
            subject,
            method_version,
            score,
            subscores,
            inputs_hash,
            slot: now.slot,
        });
        Ok(())
    }

    /// Legacy settlement for markets created before M2. See the module docs.
    pub fn resolve(ctx: Context<Resolve>) -> Result<()> {
        let r = &ctx.accounts.record;
        require!(r.outcome == OUTCOME_NONE, RtError::AlreadyResolved);
        let ev = &ctx.accounts.evidence;
        require!(ev.data_is_empty() && ev.owner == &anchor_lang::system_program::ID, RtError::UseEvidenceFlow);

        let info = &ctx.accounts.price_update;
        require_keys_eq!(*info.owner, PYTH_RECEIVER_ID, RtError::NotPythAccount);
        let px = rule::decode_price_update(&info.try_borrow_data()?).map_err(rule_err)?;
        let rule = PriceRule {
            feed_id: r.feed_id,
            strike: r.strike,
            strike_expo: r.strike_expo,
            end_ts: r.end_ts,
            window_secs: r.window_secs,
            max_conf_bps: r.max_conf_bps,
        };
        let yes = rule::evaluate(&rule, &px).map_err(rule_err)?;

        // Resolve the pm-AMM market with our PDA as authority. Side: Yes = 0, No = 1.
        let mut data = IX_RESOLVE_MARKET.to_vec();
        data.push(if yes { 0 } else { 1 });
        let ix = Instruction {
            program_id: PM_AMM_ID,
            accounts: vec![
                AccountMeta::new_readonly(ctx.accounts.authority.key(), true),
                AccountMeta::new(ctx.accounts.pm_market.key(), false),
            ],
            data,
        };
        invoke_signed(
            &ix,
            &[ctx.accounts.authority.to_account_info(), ctx.accounts.pm_market.to_account_info()],
            &[&[AUTHORITY_SEED, &[ctx.bumps.authority]]],
        )?;

        let now = Clock::get()?;
        let r = &mut ctx.accounts.record;
        r.outcome = if yes { OUTCOME_YES } else { OUTCOME_NO };
        r.settle_price = px.price;
        r.settle_conf = px.conf;
        r.settle_expo = px.expo;
        r.settle_publish_time = px.publish_time;
        r.settle_posted_slot = px.posted_slot;
        r.settle_slot = now.slot;
        r.settler = ctx.accounts.settler.key();
        emit!(Resolved {
            record: r.key(),
            pm_market: r.pm_market,
            outcome: r.outcome,
            price: px.price,
            conf: px.conf,
            expo: px.expo,
            publish_time: px.publish_time,
            settler: r.settler,
        });
        Ok(())
    }

    /// Records a fully verified Pyth update as the settlement candidate if it was published
    /// strictly earlier than the current candidate. Permissionless. Anyone can watch the feed and
    /// call this for every update in the window; the earliest one wins no matter who submits it.
    pub fn submit_evidence(ctx: Context<SubmitEvidence>) -> Result<()> {
        let r = &ctx.accounts.record;
        require!(r.outcome == OUTCOME_NONE, RtError::AlreadyResolved);
        let info = &ctx.accounts.price_update;
        require_keys_eq!(*info.owner, PYTH_RECEIVER_ID, RtError::NotPythAccount);
        let px = rule::decode_price_update(&info.try_borrow_data()?).map_err(rule_err)?;
        let yes = rule::evaluate(&price_rule(r), &px).map_err(rule_err)?;
        let ev = &mut ctx.accounts.evidence;
        require!(rule::is_earlier(ev.best_publish_time, px.publish_time), RtError::NotEarlier);
        ev.best_publish_time = px.publish_time;
        ev.price = px.price;
        ev.conf = px.conf;
        ev.expo = px.expo;
        ev.posted_slot = px.posted_slot;
        ev.yes = yes;
        ev.submitter = ctx.accounts.settler.key();
        ev.submissions = ev.submissions.saturating_add(1);
        emit!(EvidenceSubmitted {
            pm_market: ev.pm_market,
            publish_time: px.publish_time,
            price: px.price,
            conf: px.conf,
            expo: px.expo,
            yes,
            submitter: ev.submitter,
        });
        Ok(())
    }

    /// Resolves the pm-AMM market from the earliest recorded in-window update. Permissionless,
    /// and only after the window plus `FINALIZE_DELAY_SECS` have passed.
    pub fn finalize(ctx: Context<Finalize>) -> Result<()> {
        let r = &ctx.accounts.record;
        require!(r.outcome == OUTCOME_NONE, RtError::AlreadyResolved);
        let ev = &ctx.accounts.evidence;
        require!(ev.best_publish_time != 0, RtError::NoEvidence);
        let now = Clock::get()?;
        let after = rule::finalize_after(r.end_ts, r.window_secs).ok_or(RtError::Overflow)?;
        require!(now.unix_timestamp >= after, RtError::TooEarlyToFinalize);

        let yes = ev.yes;
        let mut data = IX_RESOLVE_MARKET.to_vec();
        data.push(if yes { 0 } else { 1 });
        let ix = Instruction {
            program_id: PM_AMM_ID,
            accounts: vec![
                AccountMeta::new_readonly(ctx.accounts.authority.key(), true),
                AccountMeta::new(ctx.accounts.pm_market.key(), false),
            ],
            data,
        };
        invoke_signed(
            &ix,
            &[ctx.accounts.authority.to_account_info(), ctx.accounts.pm_market.to_account_info()],
            &[&[AUTHORITY_SEED, &[ctx.bumps.authority]]],
        )?;

        let (price, conf, expo, publish_time, posted_slot) = (ev.price, ev.conf, ev.expo, ev.best_publish_time, ev.posted_slot);
        let r = &mut ctx.accounts.record;
        r.outcome = if yes { OUTCOME_YES } else { OUTCOME_NO };
        r.settle_price = price;
        r.settle_conf = conf;
        r.settle_expo = expo;
        r.settle_publish_time = publish_time;
        r.settle_posted_slot = posted_slot;
        r.settle_slot = now.slot;
        r.settler = ctx.accounts.settler.key();
        emit!(Resolved {
            record: r.key(),
            pm_market: r.pm_market,
            outcome: r.outcome,
            price,
            conf,
            expo,
            publish_time,
            settler: r.settler,
        });
        Ok(())
    }

    /// Voids an unsettled market after the settlement window and void delay have passed with no
    /// valid in-window evidence. Permissionless. Locks `record.outcome = OUTCOME_VOID` so the
    /// pm-AMM market can never be resolved to YES or NO, and CPIs into `pm_amm::accrue` so LPs
    /// can immediately claim residuals and redeem matched pairs back to collateral.
    pub fn void_market(ctx: Context<VoidMarket>) -> Result<()> {
        let r = &ctx.accounts.record;
        require!(r.outcome == OUTCOME_NONE, RtError::AlreadyResolved);

        let ev_info = &ctx.accounts.evidence;
        if ev_info.owner == &crate::ID && !ev_info.data_is_empty() {
            let data = ev_info.try_borrow_data()?;
            let mut slice: &[u8] = &data;
            let ev = Evidence::try_deserialize(&mut slice)?;
            require_keys_eq!(ev.pm_market, ctx.accounts.pm_market.key(), RtError::BadPmMarket);
            require!(ev.best_publish_time == 0, RtError::EvidenceExists);
        } else {
            // Legacy market (pre-M2): evidence PDA must be uninitialized (system-owned and empty).
            require!(
                ev_info.owner == &anchor_lang::system_program::ID && ev_info.data_is_empty(),
                RtError::BadPmMarket
            );
        }

        let now = Clock::get()?;
        let after = rule::void_after(r.end_ts, r.window_secs).ok_or(RtError::Overflow)?;
        require!(now.unix_timestamp >= after, RtError::TooEarlyToVoid);

        // Trigger final pm-AMM reserve accrual so expired pool liquidity is released to LPs.
        let ix = Instruction {
            program_id: PM_AMM_ID,
            accounts: vec![AccountMeta::new(ctx.accounts.pm_market.key(), false)],
            data: IX_ACCRUE.to_vec(),
        };
        anchor_lang::solana_program::program::invoke(
            &ix,
            &[ctx.accounts.pm_market.to_account_info()],
        )?;

        let r = &mut ctx.accounts.record;
        r.outcome = OUTCOME_VOID;
        r.settle_slot = now.slot;
        r.settler = ctx.accounts.settler.key();
        emit!(Voided {
            record: r.key(),
            pm_market: r.pm_market,
            settler: r.settler,
            slot: now.slot,
        });
        Ok(())
    }
}

fn price_rule(r: &Record) -> PriceRule {
    PriceRule {
        feed_id: r.feed_id,
        strike: r.strike,
        strike_expo: r.strike_expo,
        end_ts: r.end_ts,
        window_secs: r.window_secs,
        max_conf_bps: r.max_conf_bps,
    }
}

fn rule_err(e: RuleError) -> Error {
    match e {
        RuleError::NotPriceUpdate => RtError::NotPythAccount,
        RuleError::NotFullyVerified => RtError::NotFullyVerified,
        RuleError::WrongFeed => RtError::WrongFeed,
        RuleError::BeforeWindow => RtError::BeforeWindow,
        RuleError::AfterWindow => RtError::AfterWindow,
        RuleError::ConfidenceTooWide => RtError::ConfidenceTooWide,
        RuleError::NonPositivePrice => RtError::NonPositivePrice,
        RuleError::Overflow => RtError::Overflow,
    }
    .into()
}

#[derive(Accounts)]
#[instruction(market_id: u64)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(
        init,
        payer = creator,
        space = 8 + Record::INIT_SPACE,
        seeds = [RECORD_SEED, pm_market.key().as_ref()],
        bump
    )]
    pub record: Account<'info, Record>,
    #[account(
        init,
        payer = creator,
        space = 8 + Evidence::INIT_SPACE,
        seeds = [EVIDENCE_SEED, pm_market.key().as_ref()],
        bump
    )]
    pub evidence: Account<'info, Evidence>,
    /// CHECK: system-owned PDA that signs as the pm-AMM market authority and pays its rent.
    #[account(mut, seeds = [AUTHORITY_SEED], bump)]
    pub authority: UncheckedAccount<'info>,
    /// CHECK: created and validated by pm-AMM (PDA of market_id), re-checked after the CPI.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,
    /// CHECK: validated by pm-AMM.
    pub collateral_mint: UncheckedAccount<'info>,
    /// CHECK: validated by pm-AMM.
    #[account(mut)]
    pub yes_mint: UncheckedAccount<'info>,
    /// CHECK: validated by pm-AMM.
    #[account(mut)]
    pub no_mint: UncheckedAccount<'info>,
    /// CHECK: validated by pm-AMM.
    #[account(mut)]
    pub vault: UncheckedAccount<'info>,
    /// CHECK: validated by pm-AMM / Metaplex.
    #[account(mut)]
    pub yes_metadata: UncheckedAccount<'info>,
    /// CHECK: validated by pm-AMM / Metaplex.
    #[account(mut)]
    pub no_metadata: UncheckedAccount<'info>,
    /// CHECK: validated by pm-AMM.
    pub token_metadata_program: UncheckedAccount<'info>,
    /// CHECK: validated by pm-AMM.
    pub token_program: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
    /// CHECK: address-checked.
    #[account(address = PM_AMM_ID)]
    pub pm_amm_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
#[instruction(subject: [u8; 32])]
pub struct AnchorScore<'info> {
    #[account(mut)]
    pub anchorer: Signer<'info>,
    #[account(
        init_if_needed,
        payer = anchorer,
        space = 8 + ScoreAnchor::INIT_SPACE,
        seeds = [SCORE_SEED, anchorer.key().as_ref(), subject.as_ref()],
        bump
    )]
    pub score: Account<'info, ScoreAnchor>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Resolve<'info> {
    pub settler: Signer<'info>,
    #[account(
        mut,
        seeds = [RECORD_SEED, pm_market.key().as_ref()],
        bump = record.bump,
        has_one = pm_market
    )]
    pub record: Account<'info, Record>,
    /// CHECK: bound to the record by has_one; pm-AMM checks the authority.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,
    /// CHECK: PDA signer only.
    #[account(seeds = [AUTHORITY_SEED], bump)]
    pub authority: UncheckedAccount<'info>,
    /// CHECK: owner, discriminator, verification level and feed are checked in `resolve`.
    pub price_update: UncheckedAccount<'info>,
    /// CHECK: must be the (system-owned, empty) evidence PDA of this market: only markets created
    /// before the evidence flow existed have no evidence account.
    #[account(seeds = [EVIDENCE_SEED, pm_market.key().as_ref()], bump)]
    pub evidence: UncheckedAccount<'info>,
    /// CHECK: address-checked.
    #[account(address = PM_AMM_ID)]
    pub pm_amm_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct SubmitEvidence<'info> {
    pub settler: Signer<'info>,
    #[account(
        seeds = [RECORD_SEED, record.pm_market.as_ref()],
        bump = record.bump
    )]
    pub record: Account<'info, Record>,
    #[account(
        mut,
        seeds = [EVIDENCE_SEED, record.pm_market.as_ref()],
        bump = evidence.bump,
        constraint = evidence.pm_market == record.pm_market @ RtError::BadPmMarket
    )]
    pub evidence: Account<'info, Evidence>,
    /// CHECK: owner, discriminator, verification level, feed, window and confidence are checked in `submit_evidence`.
    pub price_update: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Finalize<'info> {
    pub settler: Signer<'info>,
    #[account(
        mut,
        seeds = [RECORD_SEED, pm_market.key().as_ref()],
        bump = record.bump,
        has_one = pm_market
    )]
    pub record: Account<'info, Record>,
    #[account(
        seeds = [EVIDENCE_SEED, pm_market.key().as_ref()],
        bump = evidence.bump,
        constraint = evidence.pm_market == pm_market.key() @ RtError::BadPmMarket
    )]
    pub evidence: Account<'info, Evidence>,
    /// CHECK: bound to the record by has_one; pm-AMM checks the authority.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,
    /// CHECK: PDA signer only.
    #[account(seeds = [AUTHORITY_SEED], bump)]
    pub authority: UncheckedAccount<'info>,
    /// CHECK: address-checked.
    #[account(address = PM_AMM_ID)]
    pub pm_amm_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct VoidMarket<'info> {
    pub settler: Signer<'info>,
    #[account(
        mut,
        seeds = [RECORD_SEED, pm_market.key().as_ref()],
        bump = record.bump,
        has_one = pm_market
    )]
    pub record: Account<'info, Record>,
    /// CHECK: either the initialized Evidence PDA (checked in `void_market` for best_publish_time == 0)
    /// or an uninitialized system-owned PDA for pre-M2 legacy markets.
    #[account(seeds = [EVIDENCE_SEED, pm_market.key().as_ref()], bump)]
    pub evidence: UncheckedAccount<'info>,
    /// CHECK: bound to the record by has_one; pm-AMM `accrue` runs on it.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,
    /// CHECK: address-checked.
    #[account(address = PM_AMM_ID)]
    pub pm_amm_program: UncheckedAccount<'info>,
}

#[account]
#[derive(InitSpace)]
pub struct Record {
    pub creator: Pubkey,
    pub pm_market: Pubkey,
    pub market_id: u64,
    pub rules_hash: [u8; 32],
    pub sources_hash: [u8; 32],
    pub feed_id: [u8; 32],
    pub strike: i64,
    pub strike_expo: i32,
    pub end_ts: i64,
    pub window_secs: u32,
    pub max_conf_bps: u16,
    pub committed_ts: i64,
    pub committed_slot: u64,
    pub outcome: u8,
    pub settle_price: i64,
    pub settle_conf: u64,
    pub settle_expo: i32,
    pub settle_publish_time: i64,
    pub settle_posted_slot: u64,
    pub settle_slot: u64,
    pub settler: Pubkey,
    pub bump: u8,
}

/// Settlement candidate of a market created from M2 on: the earliest in-window Pyth update submitted so far.
#[account]
#[derive(InitSpace)]
pub struct Evidence {
    pub pm_market: Pubkey,
    /// 0 until the first valid submission.
    pub best_publish_time: i64,
    pub price: i64,
    pub conf: u64,
    pub expo: i32,
    pub posted_slot: u64,
    pub yes: bool,
    pub submitter: Pubkey,
    pub submissions: u32,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct ScoreAnchor {
    pub anchorer: Pubkey,
    pub subject: [u8; 32],
    pub method_version: u16,
    pub score: u16,
    pub subscores: [u16; SUBSCORES],
    pub inputs_hash: [u8; 32],
    pub slot: u64,
    pub ts: i64,
    pub count: u32,
    pub bump: u8,
}

#[event]
pub struct RulesCommitted {
    pub record: Pubkey,
    pub pm_market: Pubkey,
    pub rules_hash: [u8; 32],
    pub sources_hash: [u8; 32],
    pub end_ts: i64,
    pub committed_slot: u64,
}

#[event]
pub struct ScoreAnchored {
    pub anchorer: Pubkey,
    pub subject: [u8; 32],
    pub method_version: u16,
    pub score: u16,
    pub subscores: [u16; SUBSCORES],
    pub inputs_hash: [u8; 32],
    pub slot: u64,
}

#[event]
pub struct EvidenceSubmitted {
    pub pm_market: Pubkey,
    pub publish_time: i64,
    pub price: i64,
    pub conf: u64,
    pub expo: i32,
    pub yes: bool,
    pub submitter: Pubkey,
}

#[event]
pub struct Resolved {
    pub record: Pubkey,
    pub pm_market: Pubkey,
    pub outcome: u8,
    pub price: i64,
    pub conf: u64,
    pub expo: i32,
    pub publish_time: i64,
    pub settler: Pubkey,
}

#[event]
pub struct Voided {
    pub record: Pubkey,
    pub pm_market: Pubkey,
    pub settler: Pubkey,
    pub slot: u64,
}

#[error_code]
pub enum RtError {
    #[msg("The event end time must be in the future when rules are committed")]
    EventAlreadyStarted,
    #[msg("Settlement window must be 10..=3600 seconds")]
    BadWindow,
    #[msg("Confidence limit must be 1..=1000 bps")]
    BadConfidenceLimit,
    #[msg("Strike must be positive")]
    BadStrike,
    #[msg("Rules and sources hashes must be set")]
    EmptyHash,
    #[msg("pm-AMM market does not match the committed parameters")]
    BadPmMarket,
    #[msg("Score and sub-scores must be 0..=100")]
    ScoreOutOfRange,
    #[msg("Market already resolved")]
    AlreadyResolved,
    #[msg("Not a Pyth PriceUpdateV2 account")]
    NotPythAccount,
    #[msg("Pyth update is not fully verified")]
    NotFullyVerified,
    #[msg("Pyth feed does not match the committed feed")]
    WrongFeed,
    #[msg("Price was published before the settlement window")]
    BeforeWindow,
    #[msg("Price was published after the settlement window")]
    AfterWindow,
    #[msg("Pyth confidence interval is wider than the committed limit")]
    ConfidenceTooWide,
    #[msg("Price must be positive")]
    NonPositivePrice,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("A recorded update was published earlier or at the same time: the earliest in-window update wins")]
    NotEarlier,
    #[msg("No in-window evidence has been submitted yet")]
    NoEvidence,
    #[msg("Too early to finalize: the settlement window and the finalize delay have not passed")]
    TooEarlyToFinalize,
    #[msg("This market settles through submit_evidence and finalize, not resolve")]
    UseEvidenceFlow,
    #[msg("Too early to void: the settlement window and void delay have not passed")]
    TooEarlyToVoid,
    #[msg("Cannot void: valid in-window evidence has already been submitted")]
    EvidenceExists,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn constants_agree() {
        assert_eq!(PYTH_RECEIVER_ID.to_bytes(), rule::PYTH_RECEIVER);
    }

    #[test]
    fn pm_market_offsets_follow_idl_layout() {
        // authority(32) market_id(8) collateral_mint yes_mint no_mint vault (4*32) start_ts(8) end_ts
        assert_eq!(PM_MARKET_AUTHORITY, 8);
        assert_eq!(PM_MARKET_ID, 8 + 32);
        assert_eq!(PM_MARKET_END_TS, 8 + 32 + 8 + 128 + 8);
    }
}
