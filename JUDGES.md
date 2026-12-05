# Part 3: JUDGES.md

Every claim has a command, the expected output, and the evidence link. Status: planned, working, verified.

| # | Claim | Command | Expected output | Evidence | Status |
|---|-------|---------|-----------------|----------|--------|
| 1 | Every cited fact in the README matches its original source | cat docs/sources.md | Each fact, its URL, access date and quote | The file | planned |
| 2 | The scorer produces a score and breakdown for a live market | npm run score -- MARKET_ID | Score, five sub-scores, input data used | Output file: `docs/results/m2-clean-run/claim2-score-polymarket.txt`, `claim2-score-kalshi.txt`, `claim2-score-evidence-market.txt`; method in `docs/method.md`; snapshots in `docs/results/scores/` | verified |
| 3 | The same input snapshot always gives the same score; live runs can differ as the data changes | npm run rescore -- SNAPSHOT_FILE..., and npm test | Every published snapshot recomputes to its stored score, identically on repeated runs; changed live data shows up as a new inputs hash, never as a different score for the same hash; golden vectors pass (added in M2) | Test output: `docs/results/m2-clean-run/claim3-rescore-all.txt` (27 snapshots SAME; 28 after the clean-run snapshots were merged back), `docs/results/m2-clean-run/npm-test.txt` (25 golden vectors, frozen v1, priors re-derived); tests `test/frozen-v1.test.ts`, `test/v2.test.ts` | verified |
| 4 | The scorer reads live open markets | npm run markets -- --live | A list of current markets with scores and timestamps | Output with fetch time | planned |
| 5 | The validation set of past disputed markets is scored | npm run validate | Table of known disputed markets, their scores, hits and misses | docs/results/validation.json | planned |
| 6 | The scorer beats a naive baseline | npm run validate -- --baseline | Detection rate and false-alarm rate for score vs baseline | docs/results/baseline.json | planned |
| 7 | A market can be created on devnet with its rules hash committed | npm run market -- create | Market address, rules hash, sources hash | Create transaction signature: `docs/results/m2-clean-run/claim7-create.txt` (market `DYDg73yB…`, created from a clean copy) | verified |
| 8 | Rules cannot be edited after commit | Program test: attempt to change the committed rules | Transaction fails | Test output and failed transaction | planned |
| 9 | A score is anchored on-chain and matches the published method | npm run verify -- MARKET_ID | Recomputed score equals on-chain score | Anchor transaction signature: `docs/results/m2-clean-run/claim9-verify-polymarket-v2.txt`, `claim9-verify-polymarket-v1-anchor.txt`, `claim9-verify-kalshi-v2.txt`, `claim9-verify-evidence-market.txt` | verified |
| 10 | Oracle freshness and window checks flag stale reads | npm test (oracle cases) | Stale, wide-confidence and wrong-feed cases flagged | Test output: `docs/results/m2-clean-run/npm-test.txt` (tests 13 and 15), golden vectors `o02-stale-fail`, `o04-confidence-fail`, `o06-wrong-feed` in `test/golden/` | verified |
| 11 | A market resolves by its committed rule | npm run market -- resolve MARKET_ID | Outcome computed from committed rule matches settlement | Resolve transaction signature: `docs/results/m2-clean-run/claim11-resolve-evidence-market.txt` (earliest-wins flow, market `DYDg73yB…`) | verified |
| 12 | A mismatch between outcome and committed rule is flagged | npm run market -- resolve with an injected wrong outcome | Mismatch flag raised | Output and transaction | planned |
| 13 | pm-AMM prices the demo market and the UI shows price with score | npm run quote -- MARKET_ID | pm-AMM price and risk score printed together | Output file: `docs/results/m2/demo/quote-open-demo-market.txt`, `seed-trades.txt`, `docs/results/m1-followup/quote-after-trades.txt` | working |
| 14 | The full flow works in the browser with Solflare | Open the hosted URL, create a market, view its score | Create and anchor transaction links shown by the app | Saved links in docs/demo | planned |
| 15 | Every attack in the adversarial pass has a fix | Open docs/attacks.md | Each attack, its test and the fix | The file | planned |
| 16 | Tests and CI pass | npm test | All pass | CI run link | planned |

Headline measured number (choose after M3): detection rate on the validation set of past disputed markets versus the naive baseline, together with the false-alarm rate on clean markets. Report it honestly, including misses.

## Evidence log

### M1, verified from a clean copy (5 Dec 2026, devnet)

`verified` means the command was re-run from a **clean copy** of the repo (fresh `npm ci`, no `node_modules`, no
build output) and the output matched the Expected output column. All read commands ran with **no wallet**
(`RT_WALLET=/nonexistent`), the way a judge would. Only `create`, and the `score` that anchors, used the builder wallet.
Every file is under `docs/results/m1-clean-run/`.

| Claim | Status | What the clean run showed |
|---|---|---|
| 2 | verified | Polymarket `POLY-3215008` scored 38/100 and Kalshi `OAIAGI-29` scored 48/100. Each prints the five sub-scores, the **venue prior** and **market-specific** parts on separate lines, and the input data used (venue, status, times, full rules text, inputs sha256) |
| 3 | **working** | `rescore` over every published snapshot: all SAME. `npm test`: 14/14 TypeScript (including the M1 file determinism.test.ts, since split into `test/v2.test.ts` and `test/frozen-v1.test.ts`) and 8/8 program tests. **Not `verified` yet:** the claim also requires golden vectors, which are M2 |
| 7 | verified | New market `GGu3wDp6…`: address, rules hash `43422465…1aef` and sources hash `627e0f58…b39b`, each equal on-chain. [Create tx](https://explorer.solana.com/tx/3MD9VYFxGGjqNnXFY7Rn9rmF71KQd54JrQJJ4FiBy9BrLqDP54W6eykqzG5PHQyo8u4vKKBW4GPGCRKZJC8o8Nim?cluster=devnet) |
| 9 | verified | `verify` with no wallet, on the live Polymarket market, the demo market `6VTtK86W…` and the new market `GGu3wDp6…`. Recomputed score equals the on-chain score, the anchor tx is checked on-chain, and the rules are rebuilt from the enforced on-chain rule. [Anchor tx (new market)](https://explorer.solana.com/tx/2dJLjj6ytJSUL6BSv6VapfjQL85h3VdNegeha3FoZWopZVN6gcLFMDPxAtoLJoUnXkBG8LiCiK4FzKndr6icgPnN?cluster=devnet) |
| 11 | verified | New market: Pyth 53.9180 published 16:10:15Z vs strike 54.09, so NO. Record, pm-AMM and recomputation all NO: MATCH ([resolve tx](https://explorer.solana.com/tx/t8kR7SexGHtFZ4g8L2ADHBdBxRpWt9d27W7Agre53VB5yL3v67TKNK6FMo8NmUpkRh7nsz1WufhR6vSuCFsqtyJ?cluster=devnet)). A no-wallet re-run on `q3LeEonJ…` finds its settlement tx on-chain |
| 13 | **working** | CLI part done: `quote` prints `pm-AMM price YES 54.35% NO 45.65% (live; opened YES 50.00%, +4.35 pts after 4 on-chain swaps)` next to `resolution risk 5/100`. The 4 trades were **seeded by the builder wallet** (`docs/results/m1-followup/seed-trades.txt`). **Not `verified`:** the claim says "the UI shows", and the UI is M4 |

Attacks run against these claims: `docs/attacks.md`. Earlier M1 runs: `docs/results/m1-check/`.

### M2, verified from a clean copy (5 Dec 2026, devnet)

Same meaning of `verified` as for M1. The copy was a fresh `rsync` of the repo without `node_modules`, `target` or `.git`, then
`npm ci`. Read commands ran with **no wallet** (`RT_WALLET=/nonexistent`). Files are under `docs/results/m2-clean-run/`; the
attack evidence is in `docs/results/attacks-m2/` and `docs/attacks.md`; the legacy re-check is in `docs/results/m2/legacy-check/`.

| Claim | Status | What the clean run showed |
|---|---|---|
| 2 | verified | Polymarket `POLY-3215008`: v2 score 22 (v1 was 38) with five sub-scores. Kalshi `OAIAGI-29`: 53, with dispute history and settlement delay shown as `n/a` and the reason, three sub-scores averaged. Both print the venue-level and market-specific parts on separate lines, the oracle checks (for our market) and the input data used |
| 3 | **verified** | `rescore` over the 27 snapshots published at that point (v1 and v2, each with its own method version): all SAME (28 after the clean-run snapshots were merged back, still all SAME). `npm test`: 23 TypeScript tests (frozen v1 pinned by hash, 25 golden vectors, priors re-derived from the raw data, determinism over 100 runs) and 12 program tests, all pass. A changed live input shows up as a new inputs hash, never as a different score for the same hash |
| 7 | verified | Market `DYDg73yB…` created from the clean copy: rules hash `647ebb74…2f74` and sources hash `e7ca2064…ebee4`, each equal on-chain. [Create tx](https://explorer.solana.com/tx/31SLUbb1vuciQ2UjAHCwaHmseZwreZN8RfGWmzX1ryUWHGJSF1t9b372UmdVczczY1a3xcMQe1DkKraSAsZouB3j?cluster=devnet) |
| 9 | verified | `verify` with no wallet: `jup:POLY-3215008` **v1 anchor** (38) and **v2 anchor** (22) both verify side by side; Kalshi `OAIAGI-29` v2 anchor (53, with two `n/a` sub-scores stored on-chain as 65535) verifies; the evidence-flow market verifies, including its rules text v2 rebuilt from the enforced on-chain rule |
| 10 | **verified** | `npm test`: stale (age 181 s fails, 61 s warns, 60 s passes), wide confidence (101 bps fails, exactly 100 warns) and wrong feed (a real BTC/USD account) all flagged, with exact boundaries; golden vectors `o02`, `o04`, `o06` reproduce. On devnet the program refused a genuine BTC/USD update with `WrongFeed` ([tx](https://explorer.solana.com/tx/hm8sqb1DqSif1kEagG3MXwVees9QJYw3hWXt5CMSTzhAfs1A71hnwMADS53iVG6eAJwQJkKvk9Ffwm9gYZ1WDjC?cluster=devnet)) |
| 11 | verified | Market `DYDg73yB…` settled by the earliest-wins flow from the clean copy: Pyth 55.4226 published 17:10:21Z vs strike 55.57, so NO; record, pm-AMM and the recomputation all NO: MATCH. The two later in-window updates (17:10:56, 17:11:35) were skipped as not earlier. [Resolve tx](https://explorer.solana.com/tx/2s1ucsxGPPCKjYCpwBZAiX4GhsKfxvuUAqzuaBWy2xh3aQSkY5n9GeXRUbeKFrKrGDBTrrx4smzHxEmohT4oyDZR?cluster=devnet) |
| 13 | **working** | CLI part done on the open demo market `At9vQNAe…`: `pm-AMM price YES 54.61% NO 45.39% (live; opened YES 50.00%, +4.61 pts after 3 on-chain swaps)` next to `resolution risk 3/100` with `disputeHistory n/a`. The 3 trades were **seeded by the builder wallet**. **Not `verified`:** the claim says "the UI shows", and the UI is M4 |

Claims 1, 4, 5, 6, 8, 12, 14, 15 and 16 are untouched by M2 and stay `planned`.
