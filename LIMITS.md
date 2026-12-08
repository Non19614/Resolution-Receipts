# LIMITS

What Resolution Trust cannot know, what is devnet only, and what is crude, seeded or not built.
Updated at the end of every milestone.

_Last updated: 8 Dec 2026 (full fresh-clone, live devnet lifecycle + void + manual claim attacks, and live Vercel Playwright audit recorded in `docs/verification-report.md`; program upgrade authority permanently frozen on devnet; Railway always-on keeper verified across 22 settled markets + 5 keeper auto-voids across `SOL/USD`, `BTC/USD`, `ETH/USD`, `XAU/USD`, and `PYTH/USD` in `docs/reliability.md`; `<rt-market>` embed widget, `/embed-demo`, browser-wide `/audit`, Vercel + Upstash KV devnet faucet, and live Telegram group settlement announcer verified)._

## 1. What is read live, and what is not

| Source | Read live? | What exactly | Not read |
|---|---|---|---|
| **Jupiter Prediction API** (`api.jup.ag/prediction/v1`) | Yes, `GET /markets/{id}` per score | `provider`, `title`, `status`, `closeTime`, `resolveAt`, `conditionId`, `rulesPrimary` + `rulesSecondary` | The event-level `closeCondition` and `rulesPdf`, and prices (not used in the score) |
| └ Polymarket-sourced markets | Yes, via Jupiter only | The default event listing is **100% Polymarket**: 46,527 markets across the first 2,100 events scanned on 5 Dec 2026 | UMA proposals, votes or on-chain disputes |
| └ Other external venues | **Excluded** | One external venue was excluded because its API terms restrict storing and sharing data | All data and code paths for that venue |
| **Polymarket Gamma API** (`gamma-api.polymarket.com`) | Yes, **per live Polymarket score**: `GET /markets?condition_ids=…` | This market's own UMA status history (`umaResolutionStatuses`) at runtime (not committed in git) | Votes, voters, stakes |
| **Polymarket Gamma API aggregate priors** (`data/priors-v2.json`) | **No, aggregate summary only** (computed 5 Dec 2026) | Aggregate venue statistics (`0.78%` dispute rate, `31.7 h` p90 delay, `n=53,770`) — raw third-party API rows (`data/polymarket-closed.jsonl.gz`) were removed from this public repository due to Polymarket TOS | Raw market rows (fetch locally via `scripts/collect-polymarket.ts` if authorized) |
| **Pyth** push accounts on devnet (`SOL/USD`, `BTC/USD`, `ETH/USD`, `XAU/USD`, `JUP/USD`, `PYTH/USD`) | Yes | Price, confidence, exponent, publish time, feed id, for our own markets' oracle checks, `/status` freshness, and settlement | Feeds not in `PYTH_FEEDS` (stale feeds on devnet such as BONK/WIF/JTO/LINK/SUI are excluded) |
| **Pyth Hermes / Benchmarks** | **No: HTTP 401 without a key** on 5 Dec 2026 | Nothing. This is why settlement cannot fetch the exact first Pyth message after an event (§6) | Everything |
| **PREDICT pm-AMM** on devnet | Yes | Market reserves, price, end time, resolved flag and winning side | pm-AMM mainnet |
| **Validation results** (`docs/results/baseline.json`, `data/validation/manifest.json`) | **No, aggregate summary only** (computed 5 Dec 2026) | Aggregate metrics across 948 Polymarket markets (`AUC 0.54`, `53%` detection, `41%` false alarm) — raw third-party Polymarket Gamma and Jupiter snapshots were removed from git due to API terms; one external venue was excluded because its API terms restrict storing and sharing data | Raw validation rows (rebuild locally via `scripts/build-validation-set.ts` if authorized) |

Not built as a CLI command: `npm run markets -- --live` (claim 4). The web app (`/check`) fetches live Jupiter Prediction markets directly in the browser.

## 2. Which scoring figures are sourced, and which are not

**Method v2 (current)** sources what it can and **excludes** what it cannot, instead of guessing:

| Venue | disputeHistory | settlementDelay |
|---|---|---|
| `polymarket` | **Sourced, with an erratum:** v2 uses 0.78% of 53,770 collected rows. Rows contained duplicates; over **distinct** markets it is **0.75% of 43,385** (95% interval 0.67%–0.84%). Plus this market's own history | **Sourced, with the same erratum:** v2 uses p90 31.7 h; over distinct markets p90 is 30.2 h (median 3.1 h), `closedTime` minus `endDate` |
| `resolution-trust` | **n/a, excluded.** No dispute mechanism and no history | Derived from the mechanism (window + finalize delay), not a statistic |
| any other venue | **n/a, excluded** | **n/a, excluded** |

An excluded sub-score is shown as `n/a` with its reason, and the remaining weights are renormalized. A score for an
unmeasured external venue averages **3** sub-scores, while a Polymarket score averages 5. **Scores of different venues are not directly
comparable**, because they average different sub-scores. One external venue was excluded because its API terms restrict storing and sharing data. The limits of the Polymarket figures themselves are in
`docs/method.md` §9: the data is a non-random sample (first 100 markets per day), monthly dispute counts range from 5 to
85 so disputes cluster and the interval understates the uncertainty, "delay" mixes event duration with oracle time, and
the same venue-level rate applies to every Polymarket market.

**Conventions are not measurements.** The numbers that turn those figures into risk points (`DISPUTE_RATE_FOR_MAX_RISK =
5%`, `DELAY_HOURS_FOR_MAX_RISK = 168`, 80 points for a market already disputed once, the oracle thresholds, the phrase
points, equal weights, band cut-offs 34 and 67) are choices, listed in `docs/method.md` §7a. Nothing justifies their exact
values yet. M3 tests whether the scores they produce separate disputed from clean markets.

**Method v1 (frozen)** uses fixed, **unsourced** per-venue numbers (Polymarket 60/45, resolution-trust
10/5, unknown 70/50) and always produces a number. It stays only so the anchors made with it keep recomputing.

## 3. Everything else that is crude (method v2)

- **Keyword lists and weights** for wording and sources were hand-picked, not fitted. Each phrase has a stated reason, but
  some will misfire (e.g. "officially", "announces" appear in plain, unambiguous rules).
- **The sources sub-score counts URL hosts.** It does not fetch them, so a dead link or a non-authoritative site is not
  detected. The primary-authority list is by top-level domain (`.gov`, `.mil`, `.int`, `.edu`) and the machine-host list has
  two entries (`chain.link`, `pyth.network`).
- **The oracle sub-score for markets without an on-chain oracle** is a flat 50, lowered for a named machine source and a
  stated clock time.
- **Validated in M3, and it failed to separate the classes.** On held-out past Polymarket markets the frozen score flags 53% of disputed and 41% of clean markets, with an AUC of 0.54 (95% interval 0.45 to 0.64), and it does not beat a keyword-only check (`docs/validation.md`). **It is not evidence that a market is safe or risky.** A score is not a probability.
- **The score is gameable by wording.** Two added sentences and one synonym swap moved all 39 flagged held-out disputed markets below the cut-off (`docs/attacks.md` §I).
- **One external venue was excluded because its API terms restrict storing and sharing data.** Only Polymarket external markets are inspected on `/check` and in `data/validation/`.
- **Method history.** v1 changed once during M1 without a version bump (two snapshots kept in
  `docs/results/scores-superseded/`). v1 is now pinned by hash and from M2 on any change gets a new version.

## 4. What is seeded by us, and what is test money

- **All demo-market liquidity and trades come from the builder wallet** `GM432sJmbdsrr4nDFKtPVQeoE7Xss6vXLKmS4hz2iYGM`:
  liquidity of 10–50 mUSDC per market, **four seeded trades on `6VTtK86W…`** (legacy, YES 50.00% to 54.35%,
  `docs/results/m1-followup/seed-trades.txt`) and **three on `At9vQNAe…`** (current, YES 50.00% to 54.61%,
  `docs/results/m2/demo/seed-trades.txt`). **This is not organic volume or real price discovery.**
- **mUSDC** is the pm-AMM devnet mock USDC from its hackathon faucet. Devnet SOL has no value. The external third-party pm-AMM mUSDC faucet enforces a **24-hour daily cap** (observed hit during the 7 Dec 2026 verification run); when capped, `npm run e2e` falls back to transferring 20 devnet mUSDC from the builder wallet, and judges without funds can still use the zero-funds verification path (pre-settled receipts, voided LP-return receipt, `/status`, and `/bench`).
- **Nothing is mocked in the data path.** Market data comes from Jupiter and Polymarket, prices from Pyth's devnet feed, and
  pricing from the real pm-AMM program. The only simulated case is the "wrong outcome recorded" mismatch, tested in unit tests
  because the program gives no way to record one (the on-chain flag is M5).

## 5. Score anchoring

- An anchor proves that **this wallet published this score for these exact inputs at this slot**. It does not prove the inputs
  were true. The input snapshot is published in `docs/results/scores/` so anyone can recompute it.
- **v1 anchors live at `subject`, v2 anchors at `subject@v2`**, so a newer method adds an anchor beside the old one and never
  overwrites it. Within one method, an anchorer's anchor is overwritten when it re-scores; the `ScoreAnchored` event log keeps
  the history. `verify` checks the latest method that has an anchor (override with `--method 1`).
- **Live runs differ over time** because the inputs change: feed state, observation time, rules edits and UMA history on the
  venue. The guarantee is per snapshot: **the same snapshot always gives the same score** (claim 3).
- **v2 sub-scores can be `n/a`**, stored on-chain as 65535. Any other value above 100 is refused.

## 6. Markets created through Resolution Trust (devnet only)

- **Devnet only.** Neither the Resolution Trust program nor the pm-AMM program is audited.
- **One rule type, six configured Pyth devnet feeds:** a Pyth feed strictly above a strike at a time. `SOL/USD`, `BTC/USD`, and `ETH/USD` push every ~7–90 s on devnet (default 300 s window). `XAU/USD` pushes every ~35–38 s while gold markets are open (verified across 25 devnet pushes and settled end-to-end on `BnKzrA4c…`) and pauses during commodity market weekend closures; earlier observations of ~30–45 min were during closure or devnet feed pauses. `JUP/USD` and `PYTH/USD` push more slowly (~30–45 min on devnet, default 3600 s window). Both `/create` and `/status` read live publish age from devnet and warn when a feed is slow.
- **Two settlement rules exist, by when the market was created:**
  - **Markets created before M2 (legacy, 7 of them):** the first valid in-window update submitted wins, so the settler can
    choose among the in-window prices. Their committed rules text says so, and they keep that rule.
  - **Markets created from M2 on:** the update with the **earliest `publish_time`** wins; later ones are refused; finalization
    opens 60 s after the window. This removes free choice among in-window prices, **but only if some honest party submits the
    earliest update.** If nobody does, whoever submits a later one wins. This was demonstrated on devnet
    (`docs/attacks.md` §F). **This is the assumption claim 11 now states.** The public keeper (`npm run keeper`, `docs/keeper.md`) and `market resolve`
    are such watchers, and anyone can run one. **We do not host a keeper with any uptime guarantee**, so a market's safety depends on someone running one
    at its event time. A guarantee that does not need a watcher needs Pyth's Hermes history (401 without a key); **no verifiable command in this repository
    requires a Hermes key**, by decision.
- **The feed is sparse.** The devnet push feed updates about every 40 s, and the push account holds only the latest update.
  A watcher must therefore look at least every ~40 s through the window. The window thresholds in the oracle checks are based
  on this measurement (`docs/results/m2/pyth-push-cadence.txt`).
- **If nobody settles inside the window, the market can now be voided (`void_market`) after the 60 s void delay**, locking `record.outcome = VOID (3)` so pm-AMM can never resolve to YES/NO and calling `pm_amm::accrue` so LPs can reclaim matched YES+NO liquidity as mUSDC (`claim_lp_residuals` + `redeem_pair`). Proven live on devnet market `8nNKEcRu…`: `9.999999` of `10.000000` mUSDC returned (`docs/results/m4/void-demo.txt`).
  - **Honest limit of third-party `pm_amm`:** `pm_amm` binary `Market` has no single-side void refund instruction. LPs with balanced reserves recover ~100% (minus 1 micro-USDC fixed-point rounding dust) when no trades occurred; if traders bought one-sided YES or NO before a void, only matched YES+NO pairs redeem 1:1 to USDC via `redeem_pair`, so unbalanced single-side tokens require pairing with the opposite side to redeem.
  - Three older devnet markets (`9Nnv4H2o…`, `2SLQSugh…`, `Eo4RzHWs…`) were auto-voided on devnet by the Railway keeper on 6 Dec 2026 (`docs/results/m4/keeper/railway/`); `8nNKEcRu…` was voided and its LP liquidity returned.
  - Newly created markets now default to a **300 s** (5-minute) settlement window instead of 120 s. The two existing open demo markets (`6VTtK86W…` legacy and `At9vQNAe…` earliest-wins) keep their committed 120 s window ending 16 Dec 00:00Z.
- **The mismatch check is off-chain** (`market -- resolve` in the CLI). The on-chain mismatch flag is M5.
- **pm-AMM fee share.** Half of each swap fee goes to the program's PDA, which has no withdraw instruction.
- **Program upgrade authority is permanently frozen (`Authority: none`).** Earlier, the deployer upgraded the program twice — once in M2 to deploy the evidence flow ([tx](https://explorer.solana.com/tx/6Q3jKrKgMPaW8xeF45uygzeEL6zygRQzqd8JuEWTHjNwTUWVq6c95ftVen8UoqVXwwJDZZ5w1rXGHVJ5Q1eQziG?cluster=devnet), slot `529809024`) and once in M4 to add `void_market` ([tx](https://explorer.solana.com/tx/5HSkSzaeAkVgRSi8ZACu9vkjXxeJHoMVPB2vtGqY5CGL2Fw4TK4aDzR7os8xF2ob5KePME7BnMrut8rRh9BFbqDU?cluster=devnet), slot `530194493`). On 6 Dec 2026 (`23:30:50Z`, slot `530268147`), the upgrade authority was permanently revoked via `solana program set-upgrade-authority GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP --final --url devnet` ([freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet), `docs/results/m4/freeze-authority.txt`). No one can ever upgrade `GVwDtXTz…` or add a rule-editing instruction. (The third-party PREDICT `pm_amm` program is outside our control.)

## 7. Keeper hosting, downtime, and the void path

- **Where the keeper runs:** The dedicated keeper (`HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6`, public key in `config/keepers.json`) runs on **Railway** (project `resolution-trust-keeper`, service `keeper`, region `iad`, `railway.json` with `sleepApplication: false`, `Dockerfile` + `deploy/run-keeper.sh`). Its private key lives **only** as the Railway secret variable `RT_KEEPER_KEY_JSON` (never in git, local temp copy deleted on generation). Currently `RT_RPC_URL` is pointed at `https://api.devnet.solana.com` with `RT_RPC_FALLBACK` retry/failover (swappable to a dedicated Helius/QuickNode devnet URL in Railway Variables without touching code). Verified live on 6 Dec 2026: auto-voided 3 old timed-out markets on boot and settled **3 consecutive** 300 s-window markets (`ffSqUuff…`, `EB4mRyUT…`, `9X3A839k…`) with `0` mismatches (`docs/results/m4/keeper/railway/`). Note: Railway's trial/hobby plan carries no SLA; we still do not promise uptime.
- **What happens when the keeper is down:** Earliest-wins settlement keeps the earliest valid in-window Pyth update *that someone actually submits*. Because the keeper is permissionless, anyone can act as a watcher (via `npm run keeper`, `npm run market -- resolve`, or the "Act as a watcher now" button in the web app). However, **if the keeper is down and no other honest watcher submits during the window:**
  1. An attacker can skip the earliest update and submit a later in-window update to flip the outcome, and post-settlement recomputation cannot detect it (`N01` in `docs/bench.md`; demonstrated on devnet in `docs/attacks.md` §F1).
  2. If nobody submits *any* valid in-window update at all, the market cannot settle to YES or NO (`N06`).
- **The void path:** Once `end_ts + window_secs + 60s` passes with no valid in-window update recorded (`best_publish_time == 0`), anyone (including the keeper when back online) can call `void_market`. That sets `record.outcome = VOID (3)` permanently (blocking any later YES/NO settlement) and calls `pm_amm::accrue`. **Only LP liquidity (matched YES+NO pairs) is returned** via `claim_lp_residuals` + `redeem_pair` (`9.999999` of `10.000000` mUSDC observed on devnet market `8nNKEcRu…`, `docs/results/m4/void-demo.txt`). **Single-side YES or NO holders may be unable to recover their funds**, because the third-party `pm_amm` binary `Market` has no single-side void refund instruction.

## 8. Web app, attack bench, hosting, and trader feedback

- **Settlement attack bench (`npm run bench`, `docs/bench.md`):** tests the real compiled binaries (`resolution_trust.so`, `pm_amm.so`, `mpl_token_metadata.so`) inside **local LiteSVM** across **13 distinct attack classes (103 scripted variants)** with **fabricated Pyth accounts** (owner set to the Pyth receiver by fiat). It does **not** test Pyth or Wormhole signature verification, devnet RPC reliability, transaction landing, or the keeper process.
- **Browser e2e & real Solflare pass:** real Solflare extension create + liquidity deposit + Railway settlement + keyless receipt verification passed on <https://resolution-trust.vercel.app/> (`D1s6Mbed…`, `docs/results/m4/solflare-pass.md`). Browser pm-AMM swap (`50.0%` → `55.9%`) was verified in `npm run e2e` (`docs/results/m4/e2e.txt`) using a mock Solflare via Wallet Standard (no swap was placed on `D1s6Mbed…` before close).
- **Hosting status:**
  - **Vercel hosting:** live at <https://resolution-trust.vercel.app/> (`vercel.json`, `npm run web:build` → `web/dist`).
  - **Always-on keeper host:** live on Railway (`resolution-trust-keeper` / `keeper`, `sleepApplication: false`, `HN94h9hW…`), verified settling 3 consecutive markets + auto-voiding 3 timed-out markets (`docs/results/m4/keeper/railway/`). Currently uses public `https://api.devnet.solana.com` until a dedicated devnet RPC URL is swapped into Railway's `RT_RPC_URL` variable.
- **Sell (`yesToUsdc`/`noToUsdc`), `claim_winnings`, and manual claim attacks:** verified live on devnet market `HQN61GvP…` on 7 Dec 2026 (`docs/verification-report.md` §2): sell `1.0 YES → 0.480822 mUSDC`, exact `1:1` winning claim (`+4.385606 mUSDC`), pre-settlement claim refused (`MarketNotResolved 6001`), swapped-mint wrong claim refused (`ConstraintRaw 2003`), losing-shares-only claim paid `0.000000 mUSDC`, and double claim refused (`AccountNotInitialized 3012` / `InsufficientBalance 6006`).
- **Tooling note:** Supported on Node `>=20.20.0` (tested on `v20.20.2` and GitHub Actions Node `20`; `package.json` pins `"overrides": { "@solana/errors": { "commander": "^12.1.0" } }` so `npm ci` runs with zero `EBADENGINE` warnings).
- **Real mobile Solflare pass & full think-aloud interviews (`docs/user-check.md`):** desktop Solflare extension create + deposit passed (`D1s6Mbed…`), 3 wallets from people outside the team traded on `At9vQNAe…`, and 2 of those wallets created & funded their own markets (`8MiFxK8a…` settled `NO`, `26HWu8aN…` open; `docs/group-run.md`) with 2 async feedback responses logged in `docs/user-check.md`; a real mobile-phone Solflare pass and full 15-minute think-aloud interviews covering `/create` and `/check` (`0` yet) still require manual human testing.
- **Second keeper (`docs/keeper.md`):** exact setup steps and a log template are documented, with `0` independent second-keeper settlements recorded yet.

## 9. Not built yet (by milestone)

- Full 15-minute think-aloud trader interviews (`docs/user-check.md`, currently 2 async responses logged / 0 full interviews) and optional dedicated paid RPC swap on Railway: remaining M4 items.
- On-chain mismatch flag: M5.
- CI running `npm test`, `npm run bench`, `npm run typecheck`, `npm run web:build`: live and passing in `.github/workflows/ci.yml` (`91` TS + `13` Rust tests).
- Demo video, cited external sources (`docs/sources.md`), and final submission polish: M7.
- A scoring method that actually predicts disputes (v3 + a fresh held-out set): deferred — the primary product is now Resolution Receipts, not a predictive score.
