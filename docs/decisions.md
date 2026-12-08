# Decisions Log

Dated record of architecture changes, incidents, failed experiments, and trade-offs. Nothing here is smoothed over: when a design broke or a claim turned out false, both the failure and the replacement stay in the record.

---

## 2026-12-05 — Pyth update selection: why "first message after `end_ts`" failed and why Hermes is not used

**What was planned.** In M1, markets resolved on whichever valid in-window Pyth update was submitted first (`docs/attacks.md` §B), which lets a settler wait for a favourable price inside the window. The planned M2 fix was to accept only the single Pythnet message satisfying `prev_publish_time < end_ts <= publish_time`.

**What happened.** Probing the devnet Pyth SOL/USD push account (`7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`) every 1.5 s for 150 s (`docs/results/m2/pyth-push-cadence.txt`) showed:
- Updates are pushed on-chain roughly every **40 s**.
- `prev_publish_time` is always `publish_time - 1` (pointing at the previous Pythnet message, not the previous on-chain push).
- A strict `prev_publish_time < end_ts <= publish_time` check would therefore match only when `end_ts` lands in the 1 second before a push — roughly **1 market in 40** — leaving almost every market unsettleable from the push account.
- Fetching the exact historical Pyth message for `end_ts` requires Pyth Hermes / Benchmarks, which returned **HTTP 401 without an API key** on 5 Dec 2026 (`hermes.pyth.network` and `hermes-beta.pyth.network`).

**Decision.** Do not require a Hermes key for any verifiable command in this repository. Replace the single-message rule with an on-chain **earliest-wins** evidence flow (`submit_evidence` + `finalize`) that reads the public Pyth push account directly and needs no external keys.

**Evidence.** `docs/results/m2/pyth-push-cadence.txt`, `docs/gaps.md` #10, `docs/attacks.md` §H.

---

## 2026-12-05 — Earliest-wins settlement, its demonstrated suppression attack, and stuck devnet markets

**What changed.** In M2 (program upgrade tx `6Q3jKrKg…` at slot `529809024`, program in commit `d47b5a5`), new markets create an `Evidence` PDA alongside `Record`. Anyone may call `submit_evidence` with a fully verified, in-window Pyth update; the program keeps it only if its `publish_time` is **strictly earlier** than the current candidate (`NotEarlier` 6016 otherwise). Anyone may call `finalize` starting 60 s after the window closes. The 7 pre-M2 legacy markets keep their original committed rule (`docs/results/m2/legacy-check/`).

**The demonstrated attack.** Earliest-wins can only select among updates **that someone actually submits**. On 5 Dec 2026 we ran the `suppress` attack on devnet market `GxgTAp9D7xCCvvHWTeaqsjev82j4J8VEQs4wkvkdcNae` (150 s window, no honest watcher running): the push account published #1 at `17:12:15Z` and #2 at `17:12:55Z`. Nobody submitted #1; the attacker submitted only #2 ([submit tx](https://explorer.solana.com/tx/2k9FB31Z7DyBvwybJpeaMumdE6H5aNB9c5L67p13LhHWaJwSsf5G5EQ1K6NveW7d58x2xuuAv73wgWaDdgje1JnU?cluster=devnet)) and finalized ([finalize tx](https://explorer.solana.com/tx/3RTx7diiQe9P5zZoiQ4yoQynoV7oDtCL5A4F69uXQVCTsmc3achJTWWNJeeDCghs8qabys4sVY5SC7MkV7zFKDed?cluster=devnet)). The attack **succeeded**: if #1 and #2 had been on opposite sides of the strike, the attacker would have flipped the outcome, and post-settlement recomputation would still report `MATCH` because it cannot see unsubmitted updates (`docs/attacks.md` §F1; bench attack `N01`).

**Observed liveness gap on devnet.** If nobody submits any valid in-window update, the market stays stuck because there is no void/refund path yet (bench attack `N06`). This happened in practice:
- Two legacy markets created on 5 Dec (`9Nnv4H2oWEWRQPKtVhmXhddy4VHm1jTSJhC4oxBxV6jJ` and `2SLQSughuMmDMXmvrsL5ogczJ7WcMWgr7fEkn7biExMi`) ended with no settler and remain stuck on-chain.
- During dedicated keeper testing (`BhEhgQG5uwFwF4dv8ApSYcFo8LpAFFYqCdzneW7te1iu`, `docs/results/m4/keeper/keeper-dedicated.txt` and `keeper-dedicated-run2.txt`), market `2iwMrdTTdzppF1Syiaa9PRCnj4iBAmQhPKWFXWhmqodu` was discovered, submitted ([tx](https://explorer.solana.com/tx/bVcsrP2XC1diopfW1SLmnPCsoyszTc6sxhms2mu9UM2cDAVE1DmBpFZZHKziDpmvWDcE97w4KBdvzcboiGTDUAB?cluster=devnet)), and finalized to NO ([tx](https://explorer.solana.com/tx/2vnWnR4yC2aMdTku6zRpcHy4f7KhsVEee4CRMYLWaZfXVLDHJ5wVBttUBTSgTLfbeREy2uwiAjsGbcBB73fKYvFk?cluster=devnet)) by the keeper alone; however, two other 120 s-window markets (`8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ` and `Eo4RzHWs55WhdFKdr2WqPbH4eFVXPRKrLKi7FZahxatL`) received no valid in-window update during devnet RPC / push hiccups and went stuck.

**Decision.**
1. State the **one-honest-watcher** assumption explicitly in claim 11, every receipt page, and `LIMITS.md` §6.
2. Ship a permissionless keeper (`npm run keeper`, `docs/keeper.md`, `deploy/run-keeper.sh`, `Dockerfile`) that requires no special authority — only SOL for fees.
3. Keep the stuck markets visible on-chain and in the live counters rather than hiding them; plan a void/refund timeout path for the program-hardening milestone.

**Evidence.** `docs/attacks.md` §E–F, `docs/keeper.md`, `docs/results/m3/keeper/`, `docs/results/m4/keeper/`, `docs/bench.md` (`N01`–`N06`).

---

## 2026-12-05 — Duplicate-data bug in Polymarket collection and validation (Run 1 vs Run 2)

**What happened.** The Polymarket collector queried closed markets in one-day end-date slices with inclusive endpoints on both sides. Every market ending at exactly `00:00:00Z` was collected twice: **10,674 of 55,200 raw rows (19.3%)** were duplicates. This had two consequences:
1. **Validation Run 1** (commit `a83a04f` on dataset `23d9fcf`) contained **220 repeated market IDs** across 1,172 Polymarket rows (230 distinct disputed markets in 293 rows; 722 distinct clean markets in 879 rows). It was spotted only because a printed output table listed the same market twice — `test/validation-set.test.ts` had not checked ID uniqueness.
2. **Frozen v2 priors** (`data/priors-v2.json`) had been derived from those duplicated rows: 53,770 UMA-resolved rows (0.783% disputed, p90 delay 31.7 h) instead of **43,385 distinct markets (0.751% disputed, p90 delay 30.2 h)**.

**Decision.**
1. Preserve Run 1 untouched in `docs/results/m3/run1-with-duplicates/` with an explicit disclosure (`README.md` there), recording what had already been seen (Run 1 AUC 0.564) before fixing.
2. Deduplicate the builder (`scripts/build-validation-set.ts`, commit `8b29a13`), add a uniqueness assertion to `test/validation-set.test.ts`, and rerun validation as **Run 2** over 948 distinct Polymarket markets (per pre-registered `docs/validation/PROTOCOL.md` §3).
3. Do **not** silently alter `data/priors-v2.json` or `src/scoring/v2.ts`, because v2 scores are already anchored on-chain and must remain reproducibly verifiable. Instead, disclose the erratum in `LIMITS.md` §2 and publish the deduplicated sensitivity analysis (`docs/results/m3/priors-deduplicated.json`, commit `d55f29e`).

**Evidence.** `docs/results/m3/run1-with-duplicates/README.md`, `docs/results/m3/priors-deduplicated.json`, `docs/validation/PROTOCOL.md` D1, `test/validation-set.test.ts`, commits `8b29a13` and `d55f29e`.

---

## 2026-12-05 — Failed composite risk score: negative validation and gaming attack

**What happened.** Frozen scoring method v2 was evaluated on the pre-registered held-out Polymarket test split (`docs/validation.md`):
- **Detection vs false alarms:** flags **53.4%** of disputed markets (95% CI 39%–68%) and **41.1%** of clean markets (95% CI 33%–48%).
- **Precision at the real 0.78% base rate:** **1.0%** (95% CI 0.7%–1.4%) against 0.78% for flagging everything.
- **Ranking vs baselines:** AUC **0.542** (95% CI 0.452–0.637; a coin flip is 0.50). Against the keyword-only baseline, the paired AUC difference is **-0.007** (95% CI -0.069 to +0.054). The score beat **none** of the three baselines.
- **Wording gaming attack (`scripts/gaming-attack.ts`, `docs/attacks.md` §I):** appending two harmless sentences and swapping one synonym lowered **39 of 39** flagged held-out disputed markets below the cut-off (mean score 41.7 → 20.7).

**Decision.**
1. **Do not tune v2** on the spent held-out test set.
2. **Reword claim 6 in `JUDGES.md`** (as agreed with the owner on 5 Dec 2026) from *"The scorer beats a naive baseline"* (which is false) to *"The scorer is compared with naive baselines on held-out markets, and the result is reported whatever it is"*, keeping the original wording and negative numbers in full view.
3. **Remove the composite score as the primary UI concept.** Replace it with a **Resolution Profile** of plain facts (each tagged `verified on chain`, `stated by the rules`, or `known limit`, with a CLI command to check it). Keep the old score only inside a labelled **Wording panel** on `/check` carrying the AUC 0.54 / gaming warning.

**Evidence.** `docs/validation.md`, `docs/attacks.md` §I, `docs/results/baseline.json`, `JUDGES.md` (claim 6), `web/src/pages/check.ts`, `src/receipt.ts`.

---

## 2026-12-05 / 2026-12-06 — Reframing as "Resolution Receipts" and building the offline attack bench

**Why.** After M3 proved the text risk score did not separate disputed from clean markets, keeping "the scorer is the product" would have centered the submission on a disproven claim. Meanwhile, the on-chain half — committing rules and sources before the event, locking pm-AMM authority to a PDA no person controls, settling by earliest-wins Pyth evidence, and letting anyone recompute every check — worked end to end and resisted every direct on-chain attack tried against it.

**Decision.** Reframe the product around **Resolution Receipts**:
1. **One memorable action:** create a market from a template (asset, threshold, date) with rules and sources hashed on-chain, share its link, trade on PREDICT pm-AMM, let the keeper settle it, and open a receipt page anyone can recompute in the browser or CLI.
2. **One positive measured number:** build a deterministic, offline, keyless **settlement attack bench** (`npm run bench`, LiteSVM running the real compiled `resolution_trust.so`, `pm_amm.so`, and `mpl_token_metadata.so` binaries) covering **94 scripted attacks** across window/freshness, feeds/exponents/confidence, Pyth integrity, rule edits, replay/double-settle, account substitution, wrong recorded outcomes, and watcher scenarios: **62 REFUSED, 9 FLAGGED, 16 HANDLED, 3 NEEDS_WATCHER, 4 MISSED** — with every missed and watcher-dependent attack listed first ("Bad news first").
3. **Live counters (`npm run stats` and `/`):** read devnet directly for markets created, settled by keeper vs builder, stuck markets, and recomputation mismatches (currently 0 mismatches across 9 settled markets).

**Evidence.** `bench/`, `docs/bench.md`, `docs/results/bench.json`, `test/bench.test.ts`, `src/receipt.ts`, `src/stats.ts`, `web/`, `docs/results/m4/e2e.txt`.

---

## 2026-12-06 — Pulling forward the void/timeout path (`void_market`) and widening the default window

**Why.** Observing two 120 s-window devnet markets (`8nNKEcRu…` and `Eo4RzHWs…`) go stuck during local keeper runs showed that a 2-minute window with no void path was the sharpest real-world operational failure.

**Decision.**
1. **Add permissionless `void_market` on-chain** without changing the `Record` account layout (using `outcome = OUTCOME_VOID (3)` so all 15 existing devnet accounts stay valid). `void_market` requires `now >= end_ts + window_secs + 60` (`TooEarlyToVoid`), `outcome == 0` (`AlreadyResolved`), and `best_publish_time == 0` (`EvidenceExists`), then CPIs into `pm_amm::accrue` to release expired pool reserves to LPs and permanently prevents later `submit_evidence`, `finalize`, or `resolve`.
2. **Return LP liquidity via `claim_lp_residuals` + `redeem_pair`** (`src/tx.ts`, `npm run market -- void`, and the web UI). Upgraded devnet program ([deploy tx](https://explorer.solana.com/tx/5HSkSzaeAkVgRSi8ZACu9vkjXxeJHoMVPB2vtGqY5CGL2Fw4TK4aDzR7os8xF2ob5KePME7BnMrut8rRh9BFbqDU?cluster=devnet)) and proved it live on stuck market `8nNKEcRu…`: **9.999999 of 10.000000 mUSDC** returned to the LP (`docs/results/m4/void-demo.txt`). Honest limit kept in `LIMITS.md` §6: third-party `pm_amm` has no single-side void refund for unbalanced trader shares.
3. **Harden the keeper & widen defaults:** default settlement window widened from `120 s` to `300 s` (`DEFAULT_WINDOW_SECS`); keeper upgraded with dedicated RPC + `RT_RPC_FALLBACK` failover, redacted RPC URL logging, retry backoff, and automatic `void_market`; 9 new void/liquidity-return bench variants (`V01`–`V09`) added to local LiteSVM (`13` distinct classes, `103` variants).

**Evidence.** `programs/resolution_trust/src/lib.rs`, `docs/results/m4/void-demo.txt`, `docs/bench.md` (`V01`–`V09`), `render.yaml`, `src/cli/keeper.ts`.

---

## 2026-12-06 — Freezing the program upgrade authority (`--final`)

**Why.** As long as the deployer held upgrade authority over `GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP`, the claim that *"no instruction can edit a committed rule"* carried an honest caveat: an upgrade could add one.

**Decision.** After proving `void_market` + LP liquidity return on devnet (`8nNKEcRu…`), 4 consecutive remote Railway keeper settlements (`ffSqUuff…`, `EB4mRyUT…`, `9X3A839k…`, `D1s6Mbed…`), and the real Solflare pass on Vercel (`D1s6Mbed…`), we permanently revoked the upgrade authority at slot `530268147` (`2026-12-06T23:30:50Z`, [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet)). `solana program show` now reports `Authority: none`, and every receipt page reports `Program upgrade authority: frozen: the program can never change` (`verified on chain`).

**Evidence.** `docs/results/m4/freeze-authority.txt`, `LIMITS.md` §6.

---

## 2026-12-08 — External API terms review: excluded venue & removal of stored third-party snapshots

**Why.** Before making the repository public, we reviewed external API terms for storing, displaying, and redistributing market data:
- One external venue was excluded because its API terms restrict storing and sharing data.
- Polymarket's Terms of Use (<https://polymarket.com/tos>) and Jupiter's SDK & API License Agreement (<https://developers.jup.ag/docs/legal/sdk-api-license-agreement>) also restrict redistributing stored bulk API responses and downloaded content in a public repository.

**Decision.**
1. Remove all stored data, golden vectors, code paths, UI copy, screenshots, and documentation references for the excluded external venue.
2. Remove that venue's branch from `src/scoring/v1.ts` and `src/scoring/v2.ts` (zero change to any Polymarket, Resolution Trust, or unknown-venue score; updated pinned hashes in `test/frozen-v1.test.ts`, `test/frozen-v2.test.ts`, and `docs/validation/FREEZE.md`).
3. Remove all stored Polymarket Gamma API and Jupiter Prediction API snapshot files (`data/polymarket-closed.jsonl.gz`, `data/validation/polymarket.jsonl.gz`, `docs/results/scores/jup_POLY-*`, `test/golden/rec01-*`, raw per-market validation dumps) from the repository while keeping **live read-only `/check`** (fetches live at runtime, stores nothing in git) and aggregate summary statistics (`data/priors-v2.json`, `data/validation/manifest.json`, `docs/results/baseline.json`).
4. Purge all excluded-venue and stored third-party API snapshot files from git history after creating a mirror backup.

**Evidence.** `LIMITS.md` §1–§3, `test/validation-set.test.ts`, `test/frozen-v1.test.ts`, `test/frozen-v2.test.ts`.
