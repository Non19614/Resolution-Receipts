# Scoring method

Resolution Trust scores how risky it is that a prediction market resolves wrongly or ambiguously. This file
documents the method exactly as implemented. **Method v1** (`src/scoring/v1.ts`) is frozen and **method v2**
(`src/scoring/v2.ts`) is current. Tables below are generated from the code by `scripts/gen-method-tables.ts`.

## 1. Versions, and why old anchors stay valid

- Every anchor and every snapshot records the method version it was produced with. `npm run verify` and `npm run rescore`
  recompute with exactly that version.
- `src/scoring/v1.ts` never changes. `test/frozen-v1.test.ts` pins its sha256 and re-checks every published v1 snapshot.
- v1 anchors keep their original on-chain key (`jup:ID` / `rt:ADDRESS`). v2 anchors live at `subject@v2`, so scoring with
  v2 **adds** an anchor beside the v1 one; it never overwrites it.
- Any future change to scoring logic, constants or `data/priors-v2.json` is a new version.

## 2. The score

Five sub-scores, each a **risk** from 0 (no concern) to 100 (severe), or **n/a** when there is no sourced data:

| Sub-score | What it asks |
|---|---|
| wording | Can two honest readers of the rules reach different outcomes? |
| sources | Does the market name a checkable source that decides it? |
| oracle | Is the outcome read by a machine from a feed, and are the feed checks healthy? |
| disputeHistory | How often has this resolution method been disputed, and has this market been? |
| settlementDelay | How long after the event does the market settle? |

**Total** = weighted mean of the sub-scores that have data. All five weights are 1. A sub-score that is n/a is
**excluded and the remaining weights renormalized**: with weights `w` and available sub-scores `s`, total =
Σ w·s / Σ w over the available ones. `coverage` records how many of the five were available.
Bands: `low` below 34, `medium` from 34, `high` from 67.

Every score prints two separate parts: the **venue-level** part (from sourced venue figures, the same for every market
on the venue) and the **market-specific** part (this market's own rules, data and oracle checks). They add up to the
unrounded total.

## 3. wording

Start at 10. Add the points of each phrase found in the rules (each phrase has a stated reason):

| Pattern | Points | Reason |
|---|---|---|
| `consensus of credible reporting` | +25 | the outcome is whatever a reader concludes from unnamed reporting, so two honest resolvers can disagree |
| `credible (reporting\|sources)` | +15 | relies on sources the rules do not name |
| `(sole\|its\|their) discretion` | +20 | a named party decides, so there is no rule to check the outcome against |
| `\bclarif(y\|ication)` | +10 | the rules reserve the right to change their meaning later |
| `\bambigu` | +10 | the rules themselves flag ambiguity |
| `\b(substantially\|significant(ly)?\|materially)\b` | +10 | a degree word with no number attached |
| `\b(officially\|formally)\b` | +5 | depends on what counts as official |
| `\bwidely reported\b` | +10 | depends on how widely something must be reported |
| `\b(approximately\|roughly\|around)\b` | +5 | an approximate quantity with no tolerance stated |
| `\b(deemed\|considered to be\|in the spirit)\b` | +8 | an interpretive test instead of a checkable one |
| `\b(says?\|mentions?\|announces?\|tweets?)\b` | +8 | the outcome depends on someone's words or announcement |

Then: **+20** if the rules contain no calendar date; **+20** if the rules are shorter than 120 characters; **−8** if they
say what happens when the event cannot be decided (`50-50`, `n/a`, `void`, `cancelled`, `if no …`, `otherwise`);
**−10** if the market is a numeric comparison against a named feed. Clamp to 0..100.
A calendar date is any of: `2026-12-31`, `December 31`, `Dec. 31`, `31 December`, `31st of March`, `12/31/2026`
(`DATE_RE` in `src/scoring/v2.ts`). A year alone ("by the end of 2026") is not a date. (v1 recognised only full month
names, so "by Dec 31, 2029" was wrongly penalised; v2 fixes that, v1 keeps it so old anchors recompute.)

## 4. sources

For a market with an on-chain oracle: **5**. Otherwise start from the number of distinct URL hosts in the rules:
none **70**, one **35**, two or more **20**. Then: **+20** if the source is "a consensus of credible reporting";
otherwise **−10** if the rules say which source decides (`resolution source`, `according to`, `as reported by`,
`data from`); **−5** if a primary public authority host is named (top-level domain `.gov`, `.mil`, `.int`, `.edu`);
**−15** if a machine-readable oracle host is named (`chain.link`, `pyth.network`). Clamp to 0..100.
Limits: hosts are not fetched, so a dead link or a non-authoritative site is not detected, and the authority and
machine-host lists are short on purpose.

## 5. oracle

**Without an on-chain oracle:** start at 50 ("a person reads the source"); **−20** if a machine-readable oracle host
is named; **−15** if the rules fix a clock time for the observation (e.g. `4:15 PM ET`). Clamp to 0..100.

**With an on-chain oracle** (markets created through Resolution Trust): five checks, each pass / warn / fail with points.
The sub-score is the sum of the points, clamped to 100. Every check is printed with its measured value.

| Check | What is measured | Pass | Points otherwise |
|---|---|---|---|
| feed-match | committed feed id equals the feed id of the account read | pass | none: **fail +50** |
| freshness | seconds between the feed's last update and the observation | ≤ 60s | **warn +15** up to 180s, **fail +35** beyond |
| window | committed settlement window length | 60–120s | **warn +10** if shorter than 60s (may hold no update) or up to 600s, **fail +25** beyond |
| confidence | the feed's confidence interval as bps of its price, against the committed limit | ≤ 50% of the limit | **warn +15** up to the limit, **fail +35** beyond (a settlement with this update would be rejected) |
| selection | which in-window update settles the market | earliest in window | **warn +20** if the first valid update submitted wins (legacy) |

Boundaries are exact and tested (`test/v2.test.ts`): for example age 60s passes and 61s warns; a confidence of exactly
the limit warns and one bps over fails.

## 6. disputeHistory

Only where sourced data exists:

- **Polymarket.** Venue base = `min(100, disputeRate / DISPUTE_RATE_FOR_MAX_RISK × 100)`. The rate is 0.78% (§9), so the base
  is **15.66**, rounded in the sub-score. If this market's own UMA status history (Polymarket's
  `umaResolutionStatuses`, looked up by the market's condition id) contains `disputed`, the sub-score is
  `max(base, OBSERVED_DISPUTE_RISK + DISPUTE_STEP × (disputes − 1))`, capped at 100: 80 for one dispute, 90 for three.
- **Kalshi: n/a.** Kalshi publishes no dispute record that could be sourced.
- **resolution-trust: n/a.** There is no dispute mechanism and no history: settlement is a committed rule.
- **Any other venue: n/a.**

## 7. settlementDelay

- **Polymarket.** Venue base = `min(100, p90 delay hours / DELAY_HOURS_FOR_MAX_RISK × 100)` = **18.84**
  (p90 = 31.7 h, §9). **−5** if the rules say `may resolve as soon as`; **+10** if they anticipate
  `postponed`, `delayed`, `extended` or `rescheduled`.
- **resolution-trust.** Derived from the mechanism, not a statistic: seconds from the event to the earliest finalization
  (window + finalize delay), `min(100, secs / RT_DELAY_SECS_FOR_MAX_RISK × 100)`. A legacy market settled by "first
  submitted" has no finalize delay.
- **Kalshi: n/a.** The only public settled-market listing is dominated by very short contracts, so no unbiased sample of
  Kalshi settlement times could be built. **Any other venue: n/a.**

## 7a. Conventions (choices, not measurements)

These turn sourced figures into points. Nothing measured justifies the exact values; they are named constants, printed
in the code, and **M3 tests whether the scores they produce separate disputed from clean markets**.

| Constant | Value | Meaning |
|---|---|---|
| `DISPUTE_RATE_FOR_MAX_RISK` | 0.05 | a venue where this share of markets was disputed scores 100 on the dispute base |
| `DELAY_HOURS_FOR_MAX_RISK` | 168 | a venue whose p90 settlement delay is this many hours scores 100 on the delay base |
| `OBSERVED_DISPUTE_RISK` | 80 | dispute score of a market that has itself been disputed once |
| `DISPUTE_STEP` | 5 | added per further dispute of the same market (capped at 100) |
| `RT_DELAY_SECS_FOR_MAX_RISK` | 3600 | a committed-rule market that settles this many seconds after the event scores 100 on delay |
| `BAND_MEDIUM_FROM` | 34 | scores from here are "medium" |
| `BAND_HIGH_FROM` | 67 | scores from here are "high" |

The oracle check thresholds and points (§5), the phrase points (§3) and the equal weights are conventions too.

## 8. Settlement rule of markets created through Resolution Trust

The oracle sub-score's `selection` check reflects what the program enforces:

- **Earliest wins (markets created from M2 on).** Anyone submits fully verified Pyth updates published inside the committed
  window (`submit_evidence`). The program keeps the update with the **earliest `publish_time`**; a later or equal one is
  refused (`NotEarlier`). Anyone finalizes (`finalize`) once the window plus 60 s have passed, and only if at least one
  update was submitted. A settler therefore cannot choose a favourable price among several in-window updates, provided an
  honest party submits the earliest one (see `LIMITS.md`).
- **Why not "the first Pyth message at or after the event"?** That rule checks `prev_publish_time < end_ts ≤ publish_time`.
  On the devnet push feed pushes arrive about every 40 s and `prev_publish_time` is always `publish_time − 1`
  (`docs/results/m2/pyth-push-cadence.txt`), so the rule would match one second in 40 and almost every market could never
  settle. Fetching that exact message needs Hermes history, which answered 401 without a key on 5 Dec 2026.
- **Legacy (markets created before M2).** The first valid in-window update submitted settles the market. Their committed
  rules text says so, and the legacy `resolve` instruction refuses to run on a market that has an evidence account.

## 9. Sourced figures (`data/priors-v2.json`)

> **Erratum (found in M3, 5 Dec 2026).** The figures below were computed from collected rows that contain **duplicates**: the collector's
> one-day windows include both endpoints, so a market ending exactly at 00:00:00Z was collected twice (10,674 of the 55,200 rows, 19%). Over
> **distinct** markets the figures are: 43,385 UMA-resolved markets (not 53,770), 326 disputed (not 421), a dispute rate of **0.751%**
> (not 0.78%; 95% interval 0.67% to 0.84%), a settlement delay median of 3.1 h and **p90 of 30.2 h** (not 31.7 h)
> (`docs/results/m3/priors-deduplicated.json`). v2 is frozen and still uses the original figures, because v2 anchors must stay verifiable. The
> effect is about 0.3 points on a Polymarket total, the same for every Polymarket market, and rescoring with the corrected figures changes no
> validation result. The correction belongs in a v3. Every number in this section describes the frozen figures unless it says "distinct".

Source: Polymarket's own Gamma API, `GET /markets/keyset?closed=true&limit=100&end_date_min=D&end_date_max=D+1`, first page
per end-date day, collected on 5 Dec 2026 by `scripts/collect-polymarket.ts` into `data/polymarket-closed.jsonl.gz`
(sha256 of the uncompressed rows in the priors file). `scripts/compute-priors.ts` derives the figures; `test/v2.test.ts`
re-derives them from the raw rows on every run.

| Figure | Value |
|---|---|
| Markets analysed (UMA proposals) | 53,770 |
| Disputed at least once | 421 |
| **Dispute rate** | **0.78%** (95% Wilson interval 0.71% to 0.86%) |
| **Settlement delay** | median 3.1 h, **p90 31.7 h** (`closedTime` minus `endDate`, negatives as 0; n = 53,769) |
| Window | end dates 2025-06-01 to 2026-12-01 (533 days) |

Definitions: a market counts if Gamma recorded its UMA status history (`umaResolutionStatuses` non-empty) and the history
contains `proposed`; a day counts only if at least 90% of its rows were recorded; the last 3 days of data are excluded
because a recent market can still have a dispute pending.

Limits of these figures:
- **Not a random sample.** Up to 100 markets per end-date day, the API's first page. The 55,200 collected rows are a
  sample of an unknown share of all markets.
- **Disputes cluster.** Monthly disputed counts range from 5 to 85 over the window (`docs/results/m2/priors-summary.txt`),
  so the interval above understates the real uncertainty.
- **Gamma's recorded history starts between mid-March and June 2025** (a probe found none recorded for 15 Mar 2025 and 93% recorded in June 2025). The window starts where collection started (1 Jun 2025), not where the history starts.
- **"Delay" mixes event duration and oracle time:** `endDate` is the scheduled end, and many markets (sports) can only
  resolve after the event finishes.
- **The venue-level rate is the same for every Polymarket market.** The per-market signal is the market's own history
  (disputed or not), the wording and the sources.

## 10. Golden vectors

`test/golden/*.json`: 21 **derived** vectors (synthetic inputs whose expected sub-scores, total and band were worked out by
hand from this document, with the arithmetic in each file's `note`; `scripts/make-golden.ts` refuses to write one if the
scorer disagrees) and 4 **recorded** vectors (live markets captured on 5 Dec 2026; the expected output is what the scorer
produced and was reviewed, **not** independently derived). `npm test` reproduces every one exactly and fails if the priors
file changes.

## 11. What changed from v1

| | v1 (frozen) | v2 |
|---|---|---|
| Dispute and delay figures | fixed placeholders per venue (Polymarket 60 / 45), unsourced | Polymarket: from 53,770 markets (§9); Kalshi and committed-rule markets: n/a |
| Missing data | a number was always produced | n/a sub-scores excluded, weights renormalized, coverage shown |
| This market's own dispute history | not used | used (Polymarket UMA status history) |
| Dates | full month names only | any common written form |
| Oracle | a freshness ratio and a confidence ratio | five explicit checks with thresholds, measured values and points |
| Fallback clause | not recognised | −8 wording risk |
| Machine-readable sources (Chainlink, Pyth) | not recognised | lowers sources and oracle risk |

## 12. Reproduce

```bash
npm run score -- POLY-3215008 --no-anchor      # v2 score with breakdown, checks and the input data used
npm run score -- POLY-3215008 --no-anchor --method 1   # the frozen v1 score of the same market
npm run rescore -- docs/results/scores/*/*.json        # offline: every snapshot, each with its own method version
npx tsx scripts/compute-priors.ts              # re-derive data/priors-v2.json from the raw rows
npm test                                       # frozen v1, 25 golden vectors, priors re-derivation, program tests
```
