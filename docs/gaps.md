# Self-review after each milestone

Per AGENTS.md: after each milestone, attack your own work and list the gaps.

## M1: thin end-to-end slice (5 Dec 2026)

### Found and fixed during M1

| # | Attack or check | What happened | Fix |
|---|---|---|---|
| 1 | Commit a rules text that says one thing while the enforced rule says another | `verify` only re-hashed the published rules document, so a mismatched document and on-chain rule would both "pass" | `verify` now rebuilds the rules and sources documents from the **on-chain enforced parameters** and requires them to hash to the committed values. It also checks the commitment was made before the event |
| 2 | Trade on a market whose pm-AMM authority is our PDA | pm-AMM requires the authority's mUSDC account for its fee share. Without it, **every swap fails** | `create` adds an idempotent associated token account for the PDA. A 2 mUSDC YES buy was then confirmed on devnet |
| 3 | Score our own market | The date regex missed ISO datetimes (`2026-12-05T15:31:00Z`), so it wrongly added +20 wording risk | Regex fixed, with a regression test |
| 4 | Score "The resolution source will be a consensus of credible reporting" | The scorer gave a −10 credit for naming a "resolution source" | The credit is withheld for crowd-judgement sourcing, which now adds +20. Test added |

### Found by checking each claim against JUDGES.md, and fixed

| # | Claim | Gap | Fix |
|---|---|---|---|
| 5 | all | Every command crashed without our wallet file, so a judge could not run even the read-only checks | Read-only provider when no wallet. `score` skips anchoring. `verify` falls back to the published anchorer |
| 6 | 2 | `score` printed only the inputs' hash, not the input data used | Prints venue, status, times, oracle state, observation time and the full rules text |
| 7 | 9 | `verify` did not show the anchor tx (the evidence) | Prints it, after checking on-chain that it succeeded and wrote this anchor account |
| 8 | 11 | On a re-run, `resolve` did not show the resolve tx | Finds the settlement tx on-chain from the record's history |
| 9 | 13 | `quote` printed `n/a` once a market ended; no open market existed for judges | Prints the settled payout or "awaiting settlement". Open demo market until 16 Dec 2026 |

### Open gaps (tracked) — as of M1; the current list is under "M2" below

| Gap | Risk | Where it gets fixed |
|---|---|---|
| The settler can choose any fully verified update inside the window (120 s, several prices) | The outcome can be gamed near the strike | M6 adversarial pass (e.g. first update at or after `end_ts` only, via posted Hermes update) |
| If nobody settles inside the window, the push account cannot prove an in-window price | The market cannot settle, with no void path. **Observed:** `9Nnv4H2o…` and `2SLQSugh…` (created 5 Dec by the owner from another terminal) are stuck unsettled and are kept on purpose as examples | M5 (historical posted update or void after timeout) |
| No on-chain mismatch flag; the M1 check is off-chain in the CLI | Relies on someone running the CLI | M5 |
| Program upgrade authority is the deployer | An upgrade could change behaviour | M5 (freeze or hand over), stated in LIMITS |
| Scorer priors are placeholders and not validated | The score may be opinion, not evidence | M2 method, M3 validation and baseline |
| Score anchors keyed per anchorer; anyone can anchor anything | A judge must check *whose* anchor they read | Documented. `verify --anchorer` |
| PDA fee share of swaps cannot be withdrawn | Fees stuck (devnet mUSDC) | Later; stated in LIMITS |
| Authority PDA funding: 0.03 SOL per create, leftover stays in PDA | Small SOL leak per create | Compute exact rent in M5 |
| The open demo market `6VTtK86W…` ends 16 Dec 00:00Z with a 120 s window | Someone must run `market -- resolve` then, or it cannot settle (see the push-account gap) | Run the resolver from a scheduled job before 16 Dec, or fix the settlement gap in M5 |

## M2: real scoring method (5 Dec 2026)

### Found and fixed during M2

| # | What | Gap | Fix |
|---|---|---|---|
| 10 | Planned settlement rule | I planned "accept only an update with `prev_publish_time < end_ts ≤ publish_time`" (the first Pyth message after the event). Measuring the push account showed ~40 s between pushes and `prev_publish_time = publish_time − 1`, so that rule matches 1 second in 40 and nearly every market would never settle. Hermes, which could serve that exact message, answers 401 without a key | Replaced by **earliest wins** among submitted in-window updates (`submit_evidence` + `finalize`). Evidence: `docs/results/m2/pyth-push-cadence.txt`, `docs/attacks.md` §E and §H |
| 11 | Anchors | Anchoring a v2 score for a subject would have **overwritten its v1 anchor** (anchors are keyed by wallet and subject), breaking "existing anchors stay verifiable" | v2+ anchors are keyed `subject@v2`; v1 anchors keep the bare subject. Verified side by side: `jup:POLY-3215008` v1 = 38 and v2 = 22 |
| 12 | Legacy markets and the upgrade | Adding the evidence account to the program could have broken or silently changed the rule of the 7 existing markets | The evidence PDA must be absent (system-owned, empty) for the legacy `resolve` to run, so legacy markets keep the legacy path and new markets cannot use it. All pre-M2 anchors and markets re-verified (`docs/results/m2/legacy-check/`) |
| 13 | v1 immutability | v1 had already changed once without a version bump (M1) | v1 moved to `src/scoring/v1.ts`, pinned by sha256 in `test/frozen-v1.test.ts`; every v1 snapshot is re-checked on each test run |
| 14 | My own test expectations | A v1 test used expected numbers I had not derived | Re-derived by hand from the v1 rules (56 = (50+90+35+60+45)/5), then compared with the code |
| 15 | `quote` | Printed `disputeHistory null` for an n/a sub-score | Prints `n/a` |
| 16 | A transient network error | `fetch failed` stopped one `update-rules` attack before it reached the chain | Rerun; not counted as a result |

### Open gaps after M2

| Gap | Risk | Where it gets fixed |
|---|---|---|
| **Earliest wins needs one honest watcher.** If nobody submits the first in-window update, whoever submits a later one wins. **Demonstrated** (`docs/attacks.md` §F1) | A settler can still influence the outcome when nobody is watching | A guarantee without a watcher needs Pyth Hermes history (401 without a key). With a key the exact "first message at or after the event" rule can be added |
| If nobody submits any in-window update, the market cannot settle (`9Nnv4H2o…`, `2SLQSugh…` are real examples). No void path | Funds in the market are stuck | M5 (void or fallback after a timeout) |
| 7 legacy markets keep "first valid update submitted wins" | The settler can pick among in-window prices on those | By design: their committed rules say so, and a rule must not change after commitment |
| Method v2 conventions (5% = max dispute risk, 168 h = max delay risk, 80 for a disputed market, thresholds, weights) are not measured | The score may not separate disputed from clean markets | M3 validation and baseline |
| Polymarket figures come from a non-random sample, and disputes cluster | The rate is uncertain by more than its interval | Stated in `docs/method.md` §9. A fuller sample would need the UMA contract events directly |
| Unmeasured external venue sub-scores for dispute and delay are n/a | A 3-subscore average is not comparable with a 5-subscore Polymarket total | Stated in LIMITS (one external venue was excluded because its API terms restrict storing and sharing data) |
| Golden vectors: 20 derived by hand (0 recorded third-party API vectors) | Derived vectors test the scoring rules directly; live third-party markets are checked at runtime on `/check` without committing API payloads | Labelled in each file; derived vectors are the independent check |
| On-chain mismatch flag is still off-chain (CLI) | Relies on someone running the CLI | M5 |
| Program upgrade authority is still the deployer and was used in M2 | An upgrade could change behaviour | M5 (freeze), stated in LIMITS §6 |
| PDA fee share of swaps cannot be withdrawn | Fees stuck (devnet mUSDC) | Later; stated in LIMITS |
| Authority PDA funding: 0.03 SOL per create, leftover stays in PDA | Small SOL leak per create | M5: compute exact rent |
| The open demo markets `6VTtK86W…` (legacy) and `At9vQNAe…` end 16 Dec 00:00Z, 120 s window | Each needs a watcher at that time, or it is stuck | Schedule a resolver, or M5 void path |

## M3: validation and the headline number (5 Dec 2026)

### Found during M3

| # | What | Gap | Fix or status |
|---|---|---|---|
| 17 | Collector | Day windows include both endpoints, so markets ending at exactly 00:00:00Z were collected twice: **19% of the raw rows** were duplicates. It corrupted the validation set (220 repeated ids) **and the frozen v2 priors** (43,385 distinct UMA-resolved markets, not 53,770; dispute rate 0.751%, not 0.783%) | Set rebuilt over distinct markets, run 1 kept and disclosed, a test checks ids are unique. **The priors are not changed** (v2 is frozen and anchored); the correction is documented as an erratum and belongs in a v3. Found only because a printed table showed the same market twice, so the earlier tests were not enough |
| 18 | The result | The frozen v2 score does not separate disputed from clean Polymarket markets (AUC 0.54, 95% 0.45 to 0.64) and does not beat a keyword-only check | **Open, reported.** Nothing was tuned to improve it. `docs/validation.md` |
| 19 | The result | The score is gameable by wording: 3 harmless edits move all 39 flagged disputed markets below the cut-off | **Open.** `docs/attacks.md` §I. A defence is a v3 |
| 20 | Excluded venue | One external venue was excluded because its API terms restrict storing and sharing data | Removed from code, data, UI, and docs (`docs/decisions.md`) |
| 22 | The test set | It was scored twice (run 1, then the corrected run 2) | Disclosed. It is spent: any new method needs a new held-out set |

### Open gaps after M3 (the M2 list still applies except where replaced below)

| Gap | Risk | Where it gets fixed |
|---|---|---|
| **The method does not work as a detector** (AUC 0.54, gameable, flags 41% of clean markets) | Presenting the score as evidence of risk would mislead | Reported plainly everywhere; a v3 with a fresh held-out set would be the next step, and is not started |
| The frozen v2 priors contain the duplicate-row error | Polymarket totals are about 0.3 points off | Erratum in `docs/method.md` §9 and LIMITS §2; corrected in a v3 |
| Earliest wins needs one honest watcher | A settler can still decide a market nobody watches | The public keeper (`docs/keeper.md`); we do not host one with an uptime guarantee. A guarantee without a watcher needs Hermes history (401 without a key; by decision no verifiable command needs one) |
| The open demo markets (`6VTtK86W…`, `At9vQNAe…`) end on 16 Dec 00:00Z | Each needs a keeper running then, or it is stuck | Someone runs `npm run keeper` at that time; or the M5 void path |
| Unmeasured external venues: no dispute record, one cut-off for 3 sub-scores | Scores across venues with different available sub-scores are not comparable | Stated in LIMITS; one external venue was excluded because its API terms restrict storing and sharing data |

## Resolution Receipts reframing & pre-M4 check (6 Dec 2026)

### Gaps attacked and found

| # | Area | Gap | Status |
|---|---|---|---|
| 23 | Settlement bench (`npm run bench`) | `bench/run.ts` wrote `docs/results/bench.json` and `docs/bench.md` but did not update `web/public/bench.json`, risking drift between CLI and web UI | Fixed in `bench/run.ts` |
| 24 | Web SPA wallet listeners | `renderCreate` and `renderMarket` appended to `wallet.listeners` on every route visit without cleaning up previous page listeners | Fixed in `web/src/state.ts` and `web/src/main.ts` |
| 25 | Dedicated keeper liveness & stuck markets | 2 of 3 short-window markets (`8nNKEcRu…`, `Eo4RzHWs…`) went stuck during earlier local dev runs | Fixed for LP liquidity & remote liveness: added `void_market` + LP liquidity return (`9.999999` / `10` mUSDC returned on `8nNKEcRu…`), widened default window to 300 s, deployed non-sleeping Railway keeper (`HN94h9hW…`) which auto-voided 3 old timed-out markets and settled **3 consecutive** markets (`ffSqUuff…`, `EB4mRyUT…`, `9X3A839k…`) with 0 mismatches. Remaining: single-side pm-AMM trader shares still need pairing to redeem; swapping `RT_RPC_URL` to a dedicated paid RPC recommended |
| 26 | Browser e2e vs real Solflare | `npm run e2e` uses a mock Solflare via Wallet Standard; real Solflare browser extension has not been tested by a human on <https://resolution-trust.vercel.app/> yet | Open — awaiting owner real Solflare pass |
| 27 | Always-on keeper host | Deployed live on Railway (`resolution-trust-keeper` / `keeper`, `sleepApplication: false`) and verified across 3 consecutive settlements | Closed (no uptime SLA; Railway trial/hobby plan; recommend setting dedicated `RT_RPC_URL` variable) |
| 28 | Real trader feedback | `docs/user-check.md` exists with 0 recorded sessions | Open — awaiting hosted URL + real trader sessions |
| 29 | Program hardening | Upgrade authority frozen (`Authority: none`, tx `2LGE79wt…`); on-chain mismatch flag still off-chain | Upgrade authority closed; on-chain mismatch flag open (M5) |
