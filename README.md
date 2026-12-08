<p align="center">
  <img src="docs/logo.svg" width="72" alt="Resolution Receipts logo" />
</p>
<h1 align="center">Resolution Receipts</h1>
<p align="center"><strong>Run a price pool without trusting the admin. The rules are locked on-chain before anyone joins, and anyone can check the payout afterward.</strong></p>

<p align="center">
  <a href="https://github.com/Non19614/Resolution-Receipts/actions/runs/48091182506"><img src="https://github.com/Non19614/Resolution-Receipts/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI" /></a>
  <img src="https://img.shields.io/badge/Solana-devnet-0f5c52" alt="Solana devnet" />
  <img src="https://img.shields.io/badge/Authority-none%20(frozen)-161815" alt="Program authority frozen" />
  <img src="https://img.shields.io/badge/Node-%3E%3D20.20.0-5b6159" alt="Node >=20.20.0" />
</p>

<p align="center">
  <a href="https://youtu.be/w2Vtw_7T8r8"><strong>Demo video (2:57) ↗</strong></a> ·
  <a href="https://resolution-trust.vercel.app/">Live demo ↗</a> ·
  <a href="https://resolution-trust.vercel.app/audit">Browser audit ↗</a> ·
  <a href="https://resolution-trust.vercel.app/embed-demo">Embed demo ↗</a> ·
  <a href="https://resolution-trust.vercel.app/status">Keeper status ↗</a> ·
  <a href="https://t.me/+NEka-HR8kEFhM2M0">Telegram alerts ↗</a> ·
  <a href="docs/reliability.md">Reliability table</a> ·
  <a href="docs/bench.md">Attack bench</a> ·
  <a href="docs/verification-report.md">Verification report</a> ·
  <a href="JUDGES.md">Judge checklist</a> ·
  <a href="docs/decisions.md">Decisions log</a>
</p>

<p align="center">
  <a href="https://youtu.be/w2Vtw_7T8r8"><img src="docs/video-cover.jpg" width="880" alt="Watch the Resolution Receipts demo (2:57)" /></a>
  <br />
  <sub><a href="https://youtu.be/w2Vtw_7T8r8">▶ Watch demo (2:57)</a></sub>
</p>

Pick an asset, strike, and UTC time on Solana devnet. Our permanently frozen program (`Authority: none`) locks the rule SHA-256 hash and PREDICT `pm_amm` resolution authority before trading starts, and settles from the earliest verified in-window Pyth price — so anyone can recompute the receipt afterward without trusting the creator or our servers. Scope today is strictly above-or-below price questions at a fixed UTC time across six Pyth feeds (`SOL`, `BTC`, `ETH`, `XAU` settled end-to-end; `JUP`, `PYTH` wired) — touch ("at any point") and non-price questions are not supported yet.

### Who decided?

A trading group's admin runs a weekly "SOL above $X by Friday 5pm" pool. At 5:01 two members post different prices from different exchanges, and someone says the admin picked the one he wanted. Nobody can prove otherwise because the price source, the minute, and who calls it were never fixed.

*Illustrative scenario, not a real event.*

### Try it in 3 lines

1. **No wallet (browser):** open [resolution-trust.vercel.app ↗](https://resolution-trust.vercel.app/) and click **Try without a wallet**, recompute all `40` devnet markets in your browser at [/audit ↗](https://resolution-trust.vercel.app/audit), or inspect the embeddable `<rt-market>` card at [/embed-demo ↗](https://resolution-trust.vercel.app/embed-demo).
2. **Keyless CLI:** `npm ci && npm run bench && npm run stats && npm run market -- resolve 8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z`
3. **Verify freeze on-chain:** `solana program show GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP --url devnet` → `Authority: none`

> **Warnings (read before using):**
> - **Watcher needed for earliest-wins (`N01`):** The earliest verified in-window Pyth price should decide, which needs one honest watcher; without one, an attacker can settle from a later real in-window Pyth price (attack `N01`, listed first in [docs/bench.md](docs/bench.md)). Operationally, the honest watcher is our live Railway keeper (wallet `HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6`), which settles `SOL/USD`, `BTC/USD`, `ETH/USD`, and `XAU/USD` on devnet; it carries no uptime SLA, and `N01` remains a structural property of on-chain earliest-wins (listed first in [docs/bench.md](docs/bench.md)).
> - **Single-side void loss:** If no valid Pyth update lands in the settlement window and the market is voided, only LP matched YES+NO pairs return via third-party `pm_amm`. **Single-side YES or NO holders may lose their funds** because `pm_amm` has no single-side void refund.
> - **Devnet only & unaudited:** Runs on Solana devnet with mock collateral (`mUSDC`). Neither our program nor third-party `pm_amm` is audited.

---

## Judging criteria

| Criterion | What is proven here | Check it yourself |
|---|---|---|
| **Real problem & external usage** | Removes admin discretion from group price pools. Three wallets from people outside the team traded both YES and NO on `At9vQNAe…`, and two created & funded their own markets (`8MiFxK8a…` settled `NO` by Railway keeper with `8/8` receipt API `verified: true`; `26HWu8aN…` open). | [docs/group-run.md](docs/group-run.md) · [`8MiFxK8a…` ↗](https://resolution-trust.vercel.app/receipt/8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z) |
| **Best use of PREDICT pm-AMM** | Full lifecycle via frozen PDA CPI (`initialize_market`, `deposit_liquidity`, `swap` buy & sell with accrued reserves, `resolve_market`, `claim_winnings`, `accrue` + `claim_lp_residuals` + `redeem_pair`) with direct creator override blocked (`Unauthorized 6008`). | [Best use of pm-AMM](#best-use-of-pm-amm) · [docs/verification-report.md](docs/verification-report.md) |
| **On-chain security & verifiability** | Permanently frozen program (`Authority: none`), `103` LiteSVM attack variants across `13` classes with all `4` misses and `3` watcher cases listed first, and browser-wide `/audit` recomputing every devnet market with zero backend trust. | `npm run bench` · [/audit ↗](https://resolution-trust.vercel.app/audit) · [docs/bench.md](docs/bench.md) |
| **Live operation & reliability** | Always-on Railway keeper (`HN94h9hW…`) settled `22` markets across `SOL`, `BTC`, `ETH`, and `XAU` at `+60 s` to `+71 s` after window end (median `+61 s`, `0` mismatches, `0` receipt failures across `37` terminal markets); every void classified with tx evidence. | [docs/reliability.md](docs/reliability.md) · `npm run stats` · [/status ↗](https://resolution-trust.vercel.app/status) |
| **Embeddability & integration** | Zero-dependency `<rt-market>` Shadow DOM custom element (`/embed.js`), `/embed-demo` third-party digest example, CORS `GET /api/receipt/<market>` with live ticket sentence, chat link previews, and tested TypeScript helpers. | [/embed-demo ↗](https://resolution-trust.vercel.app/embed-demo) · [docs/integrate.md](docs/integrate.md) |
| **Honesty & reproducibility** | Fresh-clone keyless verification passes with `RT_WALLET=/nonexistent` (`91` TS + `13` Rust tests), negative validation of the old composite wording score (`AUC 0.54`) reported upfront, and limits tracked in `LIMITS.md` and `JUDGES.md`. | `npm test` · [LIMITS.md](LIMITS.md) · [JUDGES.md](JUDGES.md) |

## What you have to trust

| Layer | What it covers | What breaks if it fails (and how to verify) |
|---|---|---|
| **Enforced on-chain (no trust in us)** | SHA-256 rule & source hashes committed before trading; `pm_amm` resolution authority locked to frozen PDA (`Authority: none`, [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet)); direct admin `resolve_market` refused (`Unauthorized 6008`); no rule-edit instruction (`101`); Pyth feed ID, window bounds, staleness, confidence, exponent, `earliest-wins` ordering (`NotEarlier`), `60 s` finalize delay, and irreversible `VOID` seal. | Immutable once deployed. Verify anytime with `solana program show GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP --url devnet` and `npm run bench`. |
| **Depends on Pyth & third-party `pm_amm`** | Pyth Network devnet push publishers & Wormhole receiver (`rec5EKMG…`) for timely, accurate in-window `PriceUpdateV2` prices; PREDICT `pm_amm` (`GV1FMGHR…`) for AMM swap math, vault custody, `claim_winnings`, and `redeem_pair`. | Neither third-party program is audited or controlled by us. If Pyth fails to push inside the window, the market voids; third-party `pm_amm` has no single-side void refund (only matched `YES+NO` LP pairs return). |
| **Depends on a watcher** | At least one honest party online during `[end_ts, end_ts + window_secs + 60s]` to submit the earliest in-window Pyth update (`N01`, `N02`, `N03`, `N05` in [docs/bench.md](docs/bench.md)). | Without any honest watcher, an attacker can settle from a later real in-window Pyth price (`N01`), or nobody settles (`N06`). Our Railway keeper (`HN94h9hW…`) runs live with no SLA; anyone can run a second watcher via `npm run keeper` ([docs/keeper.md](docs/keeper.md#second-keeper-independent-watcher-setup--log)). |
| **Depends on our servers (preview & API only)** | Hosted web UI, chat link unfurls (`api/preview.ts`), `GET /api/receipt/<market>`, and `/embed.js` static script on Vercel. Zero private keys and zero custody. Any devnet faucet is a convenience service only and cannot affect markets, rules, prices, or settlements. | If our servers go down, previews and `<rt-market>` embeds stop loading — but **funds and verification are unaffected**: anyone can recompute every receipt directly from Solana RPC via keyless `npm run verify` / `npm run market -- resolve` or a local `/audit` build. |

---

## One measured number (local LiteSVM)

**103 scripted attack variants across 13 distinct attack classes**, run offline with no keys (`npm run bench`): **68 refused, 10 flagged, 18 handled, 3 need a watcher, 4 missed**. The 4 misses and 3 watcher cases are listed first ([docs/bench.md](docs/bench.md), [docs/results/bench.json](docs/results/bench.json)):

| Result | Count | Meaning |
|---|---:|---|
| **REFUSED** | 68 | Rejected by the compiled on-chain program with the expected error (late/early/stale update, wrong feed, exponent overflow, wide confidence, forged Pyth account, rule edit/recommit, double settle, replay, account substitution, direct creator override, early void, void with evidence, post-void settle) |
| **FLAGGED** | 10 | Accepted or corrupted state impossible for the program to produce, detected by off-chain receipt recomputation (`checkSettlement` / `checkVoid` / hash re-derivation) |
| **HANDLED** | 18 | Legitimate actions, exact boundaries, and recovery controls (honest YES/NO settlement, exponent scaling, void + LP liquidity return `V01`) |
| **NEEDS_WATCHER** | 3 | Safe outcome holds **only because** an honest watcher submitted the earliest in-window update before finalization |
| **MISSED** | 4 | Attack or failure succeeds with neither the program nor post-settlement recomputation detecting it |

**The 4 misses (named upfront):**
1. **`G05` — Legacy: choose which update settles (first submitted wins):** applies only to the 7 pre-M2 legacy markets; attacker settles from a later in-window price while the earliest price said YES.
2. **`N01` — Suppress the earliest update (no watcher):** without any honest watcher posting `t1`, the attacker posts only `t2` and flips the outcome; post-settlement checks still say `match=true` because the chain never saw `t1`.
3. **`N04` — Correction arrives after finalize:** if the attacker finalizes before the honest watcher posts `t1`, `t1` is refused (`AlreadyResolved`) and the outcome stays NO.
4. **`N06` — Nobody submits any in-window update:** without a watcher, `finalize` fails (`NoEvidence`) and the market never reaches YES/NO (mitigated for LPs by `void_market` + matched-pair liquidity return in `V01`, while single-side trader tokens in third-party pm-AMM still require pairing to redeem).

**The 3 watcher-dependent cases (named upfront):**
1. **`N02` — Same sequence WITH an honest watcher:** watcher posts `t1` first; attacker's `t2` is refused (`NotEarlier`) and market settles YES.
2. **`N03` — Honest late correction:** attacker posts `t2` first; watcher posts earlier `t1` before finalization and replaces `t2` by design; settles YES.
3. **`N05` — Watcher beats the finalize delay at the last second:** finalize at `+59s` is refused (`TooEarlyToFinalize`), watcher posts `t1` at `+59s`, and market settles YES at `+60s`.

<details>
<summary><strong>Bench account &amp; binary provenance (0 mainnet accounts, devnet binaries + synthetic accounts)</strong></summary>

| Component in `npm run bench` | Provenance | Details |
|---|---|---|
| **Cloned from Solana mainnet** | **None (`0` accounts, `0` binaries)** | Nothing in `bench/` is cloned from Solana mainnet. |
| `pm_amm.so` (`GV1FMGHR…`) | **Dumped from Solana devnet** | Third-party PREDICT pm-AMM binary dumped once from devnet on 5 Dec 2026 (`sha256 f8c52a12…`, verified before every run; `bench/fixtures/README.md`). |
| `mpl_token_metadata.so` (`metaqbxx…`) | **Dumped from Solana devnet** | Metaplex Token Metadata binary dumped once from devnet on 5 Dec 2026 (`sha256 bb0842f6…`) because `pm_amm::initialize_market` CPIs into it. |
| `resolution_trust.so` (`GVwDtXTz…`) | **Compiled from this repo** | Built from `programs/resolution_trust/` on 6 Dec 2026 (`sha256 b6baff34…`, matching the frozen devnet binary). |
| Pyth `PriceUpdateV2` accounts | **Synthetic (`LiteSVM setAccount`)** | Account owner set to Pyth receiver (`rec5EKMG…`) by fiat with test feed ID, price, confidence, exponent, publish time, and verification byte. Pyth/Wormhole signature verification is **not** tested by the bench. |
| Collateral mint, wallets, ATAs, VM clock | **Synthetic (`LiteSVM setAccount`)** | 6-decimal mock mint, funded keypairs, and simulated clock timestamps (`bench/vm.ts`). |
| Impossible corrupted states (`O01`–`O05`, `V09`) | **Synthetic (`LiteSVM setAccount`)** | `Record` or pm-AMM `Market` bytes overwritten after settlement/void to confirm off-chain recomputation flags mismatches the program cannot emit. |

</details>

**Honest negative result (the old composite score, `npm run validate -- --baseline`):** on held-out past Polymarket markets, frozen v2 flags `53%` of disputed markets (95% CI 39%–68%) and `41%` of clean ones (33%–48%), precision `1.0%` vs `0.78%` base rate, AUC `0.54` (0.45–0.64), and loses to a keyword check (`docs/validation.md`). In the UI, the composite score is **replaced by a Resolution Profile of verifiable facts**; the old score remains only inside a clearly labelled **Wording panel** on `/check` with the validation warning (one external venue was excluded because its API terms restrict storing and sharing data).

---

## On-chain settlement reliability (`40` devnet markets)

**Live devnet counters (`npm run stats`, snapshot on 8 Dec 2026):** `40` markets created (`33` earliest-wins, `7` legacy), `31` settled (`22` by the Railway keeper `HN94h9hW…`, `1` by the earlier local dev keeper `BhEhgQG5…`, `8` by builder wallet `GM432sJm…`), `6` voided, `3` open, `0` awaiting void, **`0` mismatches**, **`0` receipt failures** across all `37` terminal markets, and **`program upgrade authority frozen`**.

- **Railway keeper (`HN94h9hW…`) settlement latency (`22` settled markets):** min `+60 s`, median `+61 s`, max `+71 s` after window end — i.e., **`0 s` to `+11 s` after the mandatory `+60 s` on-chain `FINALIZE_DELAY_SECS`**.
- **All `6` voids accounted for:** **1 deliberate test** (`6FobgN7B…`, 15 s `PYTH/USD` auto-void test), **4 pre-Railway / local-dev failures** from 5 Dec (`9Nnv4H2o…`, `2SLQSugh…`, `8nNKEcRu…`, `Eo4RzHWs…`), and **1 post-Railway feed-cadence miss** on a `60 s` `ETH/USD` window (`CykrWMke…`; next `180 s` ETH market `HMHrgU2j…` settled `YES` at `+62 s`). Every market with `>= 180 s` window while the Railway keeper was online settled `YES`/`NO` on time (`22` Railway settlements across `SOL/USD`, `BTC/USD`, `ETH/USD`, `XAU/USD`).
- **Full evidence & timestamps:** [docs/reliability.md](docs/reliability.md) · live browser recomputation across all `40` markets at [/audit ↗](https://resolution-trust.vercel.app/audit).

<details>
<summary><strong>Classification of all 6 voided markets (deliberate test vs. failure)</strong></summary>

| Market | Feed & window | Voided by | Window end → void | Classification & evidence |
|---|---|---|---|---|
| [`9Nnv4H2o…`](https://resolution-trust.vercel.app/receipt/9Nnv4H2oWEWRQPKtVhmXhddy4VHm1jTSJhC4oxBxV6jJ) | `SOL/USD` (120s, legacy) | `HN94h9hW…` ([`3fvNNse6…`](https://explorer.solana.com/tx/3fvNNse6gky7oinnBWtq4KNZWVeiURBzZbgs9eEZiqJqX5QbDytP6dfkMkwyfeYadvSr7Uuvrx1TvwKwH6SzHrYh?cluster=devnet)) | `+110404s (30.7h)` | **Failure (pre-keeper M1):** created 5 Dec before any keeper existed; later used for `legacy-stuck` test (`docs/attacks.md` G1), then auto-voided on boot by Railway keeper on 6 Dec. |
| [`2SLQSugh…`](https://resolution-trust.vercel.app/receipt/2SLQSughuMmDMXmvrsL5ogczJ7WcMWgr7fEkn7biExMi) | `SOL/USD` (120s, legacy) | `HN94h9hW…` ([`2H4ddtyp…`](https://explorer.solana.com/tx/2H4ddtypKcSG9kMLNcsBqDUJaMpNoTjXbvPg8x8rJApU11ZF32NBeXZ68oSJFbphWWBn5CgB5oGRoAvoLKVJBjJb?cluster=devnet)) | `+109743s (30.5h)` | **Failure (pre-keeper M1):** created 5 Dec before any keeper existed (`docs/decisions.md`); auto-voided on boot by Railway keeper on 6 Dec. |
| [`8nNKEcRu…`](https://resolution-trust.vercel.app/receipt/8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ) | `SOL/USD` (120s, earliest-wins) | `GM432sJm…` ([`3rpG2utA…`](https://explorer.solana.com/tx/3rpG2utAa6PfevFYN2Tcf3sD88w9hoMV36uwrthF47Bwpou8nPsDqZY4Sq9waAoqyDUiYkhfPk5tc36EYFhoLcB8?cluster=devnet)) | `+84660s (23.5h)` | **Failure → void proof:** missed 120 s window during local dev keeper hiccup (`docs/decisions.md`), motivating `void_market`; voided by builder on 6 Dec, returning `9.999999 / 10.000000 mUSDC`. |
| [`Eo4RzHWs…`](https://resolution-trust.vercel.app/receipt/Eo4RzHWs55WhdFKdr2WqPbH4eFVXPRKrLKi7FZahxatL) | `SOL/USD` (120s, earliest-wins) | `HN94h9hW…` ([`4EUSdxKF…`](https://explorer.solana.com/tx/4EUSdxKFJ8VmKdXEZ8ZwhJhWg8yRm5Hh8LSrSQMnfvjti79uf4nmLhALgKMbBkVrFuL5CMWRMNzcYE7kuiJzwTRK?cluster=devnet)) | `+95702s (26.6h)` | **Failure (pre-Railway local e2e):** throwaway e2e market missed 120 s window during local dev keeper hiccup; auto-voided on boot by Railway keeper on 6 Dec. |
| [`6FobgN7B…`](https://resolution-trust.vercel.app/receipt/6FobgN7BurzKHbXt7rG7ypSsZ8Ai2TNsj68tioadXmj1) | `PYTH/USD` (15s, earliest-wins) | `HN94h9hW…` ([`3cB25WNG…`](https://explorer.solana.com/tx/3cB25WNGB7GDiGgin533rgHk3QqgWvGW7N1MVMExqRqM8pVyB1MdNQm9KgohscX6ZRhF42fE7fuEJRjhwe9pydgj?cluster=devnet)) | `+60s` | **Deliberate test:** `PYTH/USD` intentionally created with a `15 s` window (`docs/verification-report.md` §2 M2) to verify Railway auto-void (`+60 s`) and LP return (`9.999999 / 10.000000 mUSDC`). |
| [`CykrWMke…`](https://resolution-trust.vercel.app/receipt/CykrWMkepQnduEb6nZFHWT2PnemPtNvgTcE2fJvJ7EJX) | `ETH/USD` (60s, earliest-wins) | `HN94h9hW…` ([`3BGNayNr…`](https://explorer.solana.com/tx/3BGNayNrT67TH9CTthSwcbgyhXFtZiWm8Z1KGK2FqwPDbW9mBgJnS6pf82z4UV2HPdJ9joDbGUyqiUms4nBzgTjn?cluster=devnet)) | `+62s` | **Failure (window too short for ETH devnet push):** `ETH/USD` created with a `60 s` window; no devnet ETH push arrived in those 60 s, so Railway keeper auto-voided on schedule (`+62 s`). Next `180 s` ETH market (`HMHrgU2j…`) settled `YES` (`+62 s`). |

</details>

<details>
<summary><strong>Every market on Solana devnet (40 markets — status, settler wallet, window-end latency)</strong></summary>

| # | Committed (UTC) | Market | Feed & strike | Flow | Window | Status | Settler wallet | Window end → settle/void |
|---:|---|---|---|---|---:|---|---|---:|
| 1 | `2026-12-05T15:24Z` | [`9YP6K8bg…`](https://resolution-trust.vercel.app/receipt/9YP6K8bgHZbouMkQ6xsFJBAdYbLqXDf8jwjeySapN3s8) | `SOL/USD` > $55.29 | legacy | 120s | **NO** | `GM432sJm…` (builder) | `-80s` |
| 2 | `2026-12-05T15:30Z` | [`9Nnv4H2o…`](https://resolution-trust.vercel.app/receipt/9Nnv4H2oWEWRQPKtVhmXhddy4VHm1jTSJhC4oxBxV6jJ) | `SOL/USD` > $55.37 | legacy | 120s | **VOID** | `HN94h9hW…` (Railway keeper) | `+110404s (30.7h)` |
| 3 | `2026-12-05T15:32Z` | [`q3LeEonJ…`](https://resolution-trust.vercel.app/receipt/q3LeEonJyHv2KFWBwBC5s8zBbtFPp3K1kdhhaNxayHk) | `SOL/USD` > $54.99 | legacy | 120s | **NO** | `GM432sJm…` (builder) | `-109s` |
| 4 | `2026-12-05T15:41Z` | [`2SLQSugh…`](https://resolution-trust.vercel.app/receipt/2SLQSughuMmDMXmvrsL5ogczJ7WcMWgr7fEkn7biExMi) | `SOL/USD` > $54.60 | legacy | 120s | **VOID** | `HN94h9hW…` (Railway keeper) | `+109743s (30.5h)` |
| 5 | `2026-12-05T15:43Z` | [`6VTtK86W…`](https://resolution-trust.vercel.app/market/6VTtK86WBacnYka41zrhAkMx6JFJFWLoUpERAW1A2DN5) | `SOL/USD` > $54.76 | legacy | 120s | **OPEN** | — | `—` |
| 6 | `2026-12-05T16:00Z` | [`HMzBaAjM…`](https://resolution-trust.vercel.app/receipt/HMzBaAjMHYnxnu3pPVrHkmjgcfjF9YBBSFJFmQCRHkjr) | `SOL/USD` > $54.09 | legacy | 300s | **NO** | `GM432sJm…` (builder) | `-259s` |
| 7 | `2026-12-05T16:03Z` | [`GGu3wDp6…`](https://resolution-trust.vercel.app/receipt/GGu3wDp6p9MmCX8zP9SVzW1iermhYCsZanrdaAQegHde) | `SOL/USD` > $54.09 | legacy | 120s | **NO** | `GM432sJm…` (builder) | `-99s` |
| 8 | `2026-12-05T16:52Z` | [`4L59Nj3d…`](https://resolution-trust.vercel.app/receipt/4L59Nj3d5Q6eFbAUog2Eh9Wf2ziucGVmuGdk9S3xmqWx) | `SOL/USD` > $55.10 | earliest-wins | 120s | **YES** | `GM432sJm…` (builder) | `+63s` |
| 9 | `2026-12-05T17:03Z` | [`DYDg73yB…`](https://resolution-trust.vercel.app/receipt/DYDg73yB4fBYuYFzXRmUXVuaQorWjCyTZLoLzvxV9zpY) | `SOL/USD` > $55.57 | earliest-wins | 120s | **NO** | `GM432sJm…` (builder) | `+65s` |
| 10 | `2026-12-05T17:05Z` | [`GxgTAp9D…`](https://resolution-trust.vercel.app/receipt/GxgTAp9D7xCCvvHWTeaqsjev82j4J8VEQs4wkvkdcNae) | `SOL/USD` > $55.62 | earliest-wins | 150s | **NO** | `GM432sJm…` (builder) | `+64s` |
| 11 | `2026-12-05T17:17Z` | [`At9vQNAe…`](https://resolution-trust.vercel.app/market/At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo) | `SOL/USD` > $55.10 | earliest-wins | 120s | **OPEN** | — | `—` |
| 12 | `2026-12-05T18:02Z` | [`ALbZFind…`](https://resolution-trust.vercel.app/receipt/ALbZFindpno8ozKbZqN9cnGAmsGgAJgynnEf2FNnGWUe) | `SOL/USD` > $56.84 | earliest-wins | 120s | **YES** | `GM432sJm…` (builder) | `+63s` |
| 13 | `2026-12-05T18:55Z` | [`8nNKEcRu…`](https://resolution-trust.vercel.app/receipt/8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ) | `SOL/USD` > $56.08 | earliest-wins | 120s | **VOID** | `GM432sJm…` (builder) | `+84660s (23.5h)` |
| 14 | `2026-12-05T18:55Z` | [`2iwMrdTT…`](https://resolution-trust.vercel.app/receipt/2iwMrdTTdzppF1Syiaa9PRCnj4iBAmQhPKWFXWhmqodu) | `SOL/USD` > $56.17 | earliest-wins | 120s | **NO** | `BhEhgQG5…` (local dev keeper) | `+65s` |
| 15 | `2026-12-05T19:34Z` | [`Eo4RzHWs…`](https://resolution-trust.vercel.app/receipt/Eo4RzHWs55WhdFKdr2WqPbH4eFVXPRKrLKi7FZahxatL) | `SOL/USD` > $55.60 | earliest-wins | 120s | **VOID** | `HN94h9hW…` (Railway keeper) | `+95702s (26.6h)` |
| 16 | `2026-12-06T22:24Z` | [`ffSqUuff…`](https://resolution-trust.vercel.app/receipt/ffSqUuffxkFXc6Nwq92CkevMJynoXTXPsPdm27XML5h) | `SOL/USD` > $61.28 | earliest-wins | 300s | **NO** | `HN94h9hW…` (Railway keeper) | `+71s` |
| 17 | `2026-12-06T22:25Z` | [`9X3A839k…`](https://resolution-trust.vercel.app/receipt/9X3A839k3ftae5PEhZD35kVsDxkv6HngDRBFC5aJWhHj) | `SOL/USD` > $61.26 | earliest-wins | 300s | **NO** | `HN94h9hW…` (Railway keeper) | `+61s` |
| 18 | `2026-12-06T22:26Z` | [`EB4mRyUT…`](https://resolution-trust.vercel.app/receipt/EB4mRyUTM5tM2LhiFvZJtNjBMxYPg8dPDZVfWPMWhz6D) | `SOL/USD` > $61.29 | earliest-wins | 300s | **NO** | `HN94h9hW…` (Railway keeper) | `+61s` |
| 19 | `2026-12-06T23:04Z` | [`D1s6Mbed…`](https://resolution-trust.vercel.app/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr) | `SOL/USD` > $61.79 | earliest-wins | 300s | **NO** | `HN94h9hW…` (Railway keeper) | `+60s` |
| 20 | `2026-12-07T00:00Z` | [`Akxk2bMN…`](https://resolution-trust.vercel.app/receipt/Akxk2bMNMKoQu1SQYTbsPGb1uYzLGS1g7GEz8crnivHY) | `SOL/USD` > $61.11 | earliest-wins | 300s | **YES** | `HN94h9hW…` (Railway keeper) | `+60s` |
| 21 | `2026-12-07T00:20Z` | [`2Xud3mgC…`](https://resolution-trust.vercel.app/receipt/2Xud3mgCsAezhWPCVASsddbMtw8vV6eBPkSmg3Y1mfVn) | `SOL/USD` > $61.28 | earliest-wins | 300s | **NO** | `HN94h9hW…` (Railway keeper) | `+61s` |
| 22 | `2026-12-07T06:16Z` | [`A1nnxgok…`](https://resolution-trust.vercel.app/receipt/A1nnxgok4WYhhhPxzvoB7Yq2QrHno2LBFXTZs4JjG7Vb) | `SOL/USD` > $61.87 | earliest-wins | 300s | **NO** | `HN94h9hW…` (Railway keeper) | `+61s` |
| 23 | `2026-12-07T06:17Z` | [`4pbYVnSX…`](https://resolution-trust.vercel.app/receipt/4pbYVnSXwaHMxwXYYe3fBUPyVThhrGNnXmYbJvCm1fTn) | `SOL/USD` > $61.94 | earliest-wins | 300s | **NO** | `HN94h9hW…` (Railway keeper) | `+70s` |
| 24 | `2026-12-07T06:35Z` | [`HQN61GvP…`](https://resolution-trust.vercel.app/receipt/HQN61GvPuRmyKkFx7DoP1bwGQuSv3kqxBoUNupLuNyqx) | `SOL/USD` > $61.88 | earliest-wins | 60s | **YES** | `HN94h9hW…` (Railway keeper) | `+61s` |
| 25 | `2026-12-07T06:35Z` | [`6FobgN7B…`](https://resolution-trust.vercel.app/receipt/6FobgN7BurzKHbXt7rG7ypSsZ8Ai2TNsj68tioadXmj1) | `PYTH/USD` > $0.0418 | earliest-wins | 15s | **VOID** | `HN94h9hW…` (Railway keeper) | `+60s` |
| 26 | `2026-12-07T06:37Z` | [`BPC1rnhX…`](https://resolution-trust.vercel.app/receipt/BPC1rnhXm57hB5cnW3Nde9LfB1u1XSPptDjPpWyP3c8g) | `SOL/USD` > $61.86 | earliest-wins | 300s | **NO** | `HN94h9hW…` (Railway keeper) | `+61s` |
| 27 | `2026-12-07T06:52Z` | [`GHzTxT5f…`](https://resolution-trust.vercel.app/receipt/GHzTxT5fqeb78Tsrq6zW5qMNSaYMtSHe9cBdD8QRfJZi) | `BTC/USD` > $48197.73 | earliest-wins | 60s | **NO** | `HN94h9hW…` (Railway keeper) | `+61s` |
| 28 | `2026-12-07T06:52Z` | [`CykrWMke…`](https://resolution-trust.vercel.app/receipt/CykrWMkepQnduEb6nZFHWT2PnemPtNvgTcE2fJvJ7EJX) | `ETH/USD` > $1490.40 | earliest-wins | 60s | **VOID** | `HN94h9hW…` (Railway keeper) | `+62s` |
| 29 | `2026-12-07T09:13Z` | [`HMHrgU2j…`](https://resolution-trust.vercel.app/receipt/HMHrgU2jRTDJUMN2ejUQMExNAHRV9pWPrQBCR7o6GcJx) | `ETH/USD` > $1509.50 | earliest-wins | 180s | **YES** | `HN94h9hW…` (Railway keeper) | `+62s` |
| 30 | `2026-12-07T09:36Z` | [`6mZ15ZP7…`](https://resolution-trust.vercel.app/receipt/6mZ15ZP7VtsrHNty76PJbupjZquVHcNY197LrfdiVXVZ) | `SOL/USD` > $62.67 | earliest-wins | 300s | **YES** | `HN94h9hW…` (Railway keeper) | `+61s` |
| 31 | `2026-12-08T04:33Z` | [`BnKzrA4c…`](https://resolution-trust.vercel.app/receipt/BnKzrA4cAfFzYb1MfBz8pT3ABY9yoUWZZR5Yod3DHKz8) | `XAU/USD` > $3775.70 | earliest-wins | 300s | **YES** | `HN94h9hW…` (Railway keeper) | `+70s` |
| 32 | `2026-12-08T06:07Z` | [`8MiFxK8a…`](https://resolution-trust.vercel.app/receipt/8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z) | `SOL/USD` > $60.44 | earliest-wins | 300s | **NO** | `HN94h9hW…` (Railway keeper) | `+70s` |
| 33 | `2026-12-08T06:11Z` | [`26HWu8aN…`](https://resolution-trust.vercel.app/market/26HWu8aNkUKZD1b9y8syoSoiVzgQ936ANhAXNrweg3Z4) | `SOL/USD` > $59.79 | earliest-wins | 300s | **OPEN** | — | `—` |
| 34 | `2026-12-08T11:36Z` | [`EPxaVS5A…`](https://resolution-trust.vercel.app/receipt/EPxaVS5AViYE2Zwa64qPQ4u7UZwHCZm9VeMGDwhUEjDx) | `SOL/USD` > $60.40 | earliest-wins | 60s | **YES** | `HN94h9hW…` (Railway keeper) | `+62s` |
| 35 | `2026-12-08T11:36Z` | [`FyRsb1gC…`](https://resolution-trust.vercel.app/receipt/FyRsb1gCCBLkQEWw27zmCz5ANiC37kvVADNxuVpxFdtC) | `SOL/USD` > $60.46 | earliest-wins | 120s | **NO** | `HN94h9hW…` (Railway keeper) | `+61s` |
| 36 | `2026-12-08T11:51Z` | [`E98fjKMw…`](https://resolution-trust.vercel.app/receipt/E98fjKMwqRpM63bFnZSgLBnQjpJkKWZjbgePUA5Z983R) | `SOL/USD` > $60.17 | earliest-wins | 60s | **YES** | `HN94h9hW…` (Railway keeper) | `+60s` |
| 37 | `2026-12-08T12:16Z` | [`AzxmXCD2…`](https://resolution-trust.vercel.app/receipt/AzxmXCD2tgZRgD8keaccKx5ZeJ5kE7RQewKL2Y16GYxS) | `SOL/USD` > $61.49 | earliest-wins | 300s | **NO** | `HN94h9hW…` (Railway keeper) | `+62s` |
| 38 | `2026-12-08T12:39Z` | [`AEFfWE4m…`](https://resolution-trust.vercel.app/receipt/AEFfWE4mQXJtXsWDWAeihTgf62PrzjzHDktnxQSGkqwU) | `XAU/USD` > $3694.45 | earliest-wins | 3600s | **YES** | `HN94h9hW…` (Railway keeper) | `+61s` |
| 39 | `2026-12-08T12:40Z` | [`5uLAq7qs…`](https://resolution-trust.vercel.app/receipt/5uLAq7qsv7j78kgswzruTWEbtB4bAPfDu6zVLj8HZk76) | `XAU/USD` > $3694.45 | earliest-wins | 3600s | **YES** | `HN94h9hW…` (Railway keeper) | `+61s` |
| 40 | `2026-12-08T12:55Z` | [`HMPtBYnm…`](https://resolution-trust.vercel.app/receipt/HMPtBYnmAZgUCnPJ1k15UQXuZtrV3mHFkszrVUZ3Tc64) | `BTC/USD` > $48147.40 | earliest-wins | 300s | **NO** | `HN94h9hW…` (Railway keeper) | `+62s` |

</details>

---

## What this does

Commit a Pyth price rule and its SHA-256 hash on Solana before trading starts, locking `pm_amm` resolution authority to our permanently frozen PDA (`Authority: none`) so direct admin resolution is refused (`Unauthorized 6008`) and no rule-editing instruction exists (`101`).
Settlement uses the earliest valid in-window Pyth update finalized after 60 s, and anyone can recompute every receipt from on-chain state — in the browser ([/audit ↗](https://resolution-trust.vercel.app/audit)), via `GET /api/receipt/<market>`, or with one keyless CLI command — without trusting us.

**Embedding paths (tested today):** Designed to be embedded; **there is no mini-app or in-chat trading execution, and no external integrators or production apps exist yet**. Tested paths in this repo:
- **Zero-dependency custom element (`<rt-market>`):** drop `<script src="https://resolution-trust.vercel.app/embed.js" defer></script>` and `<rt-market market="..."></rt-market>` into any HTML page to render the plain-language ticket sentence and strictly gated verified badge from `/api/receipt/<market>`. Live demo at [/embed-demo ↗](https://resolution-trust.vercel.app/embed-demo) + unit tests in `test/embed.test.ts`.
- **Chat link previews:** `/market/<addr>` and `/receipt/<addr>` unfurl in Telegram, Discord, and X via `api/preview.ts` (live-verified on Vercel).
- **Read-only Telegram settlement announcer (`src/telegram.ts`):** optional feature-flagged (`RT_TELEGRAM_ENABLED`) fire-and-forget alert inside the Railway keeper (`try/catch`, `4 s` timeout, zero custody, never blocks settlement) that posts only public facts (market, outcome, `8/8` check status, receipt link) directly into our **[Resolution R Telegram group ↗](https://t.me/+NEka-HR8kEFhM2M0)** — live-verified on `XAU/USD` markets [`AEFfWE4m…`](https://resolution-trust.vercel.app/receipt/AEFfWE4mQXJtXsWDWAeihTgf62PrzjzHDktnxQSGkqwU) (`YES`, `8/8 VERIFIED`) and [`5uLAq7qs…`](https://resolution-trust.vercel.app/receipt/5uLAq7qsv7j78kgswzruTWEbtB4bAPfDu6zVLj8HZk76) (`YES`, `8/8 VERIFIED`), and earlier on `SOL/USD` [`E98fjKMw…`](https://resolution-trust.vercel.app/receipt/E98fjKMwqRpM63bFnZSgLBnQjpJkKWZjbgePUA5Z983R) (screenshot [docs/evidence/telegram-announcement.jpg](docs/evidence/telegram-announcement.jpg)).
- **Receipt JSON API:** `GET /api/receipt/<market>` returns the recomputed checks and live `ticket` sentence as CORS-enabled JSON (live-verified `HTTP 200` on Vercel + `test/api-receipt.test.ts`).
- **TypeScript helpers:** `createMarket`, `readMarket`, and `buildReceipt` documented with tested code in [docs/integrate.md](docs/integrate.md).

### FAQ: What if the price update never arrives?

If no valid Pyth update is recorded before `end_ts + window_secs`, then after a **60 s grace period** anyone (including the permissionless keeper) can call `void_market`. That permanently seals `outcome = VOID` on-chain so `pm_amm` can never pay YES or NO, and triggers `pm_amm::accrue` so LPs can reclaim matched YES+NO pairs as `mUSDC` (`9.999999` of `10.000000` mUSDC observed on devnet markets `8nNKEcRu…` and `6FobgN7B…`). **Single-side limit:** third-party `pm_amm` has no single-side void refund instruction — only `redeem_pair` (1 YES + 1 NO → 1 mUSDC) — so single-side YES or NO holders may be unable to recover their funds on a voided market.

---

## What is real and what is simulated

| Area | What is real | What is simulated, test-only, or limited |
|---|---|---|
| **Chain & money** | Real Solana devnet transactions, frozen upgrade authority (`Authority: none`, [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet)), real PREDICT `pm_amm` CPIs, real Pyth devnet push feeds | **Devnet only.** Mock collateral (`mUSDC` from the pm-AMM faucet) and devnet SOL have zero real value. Neither Resolution Trust nor `pm_amm` is audited. |
| **Market volume & trades** | **3 wallets from people outside the team** (`DKVE1481…`, `6LeK4j8M…`, `DCMcLBiy…`) traded both YES and NO on `At9vQNAe…`, and **2 of those wallets** created & funded their own markets (`8MiFxK8a…` by `DKVE1481…` and `26HWu8aN…` by `DCMcLBiy…`; txs in [docs/group-run.md](docs/group-run.md)), alongside real on-chain `pm_amm` swaps on devnet (`6VTtK86W…` and e2e test markets) | **Creator-seeded trades:** all earlier demo liquidity (10–50 mUSDC) and earlier demo swaps (`6VTtK86W…` 4 swaps, `At9vQNAe…` 3 builder swaps + 1 team Solflare swap) were placed by team wallets (`GM432sJm…`, `EvwEEKgC…`). |
| **Browser wallet pass vs. Playwright e2e** | **Real Solflare extension pass** on <https://resolution-trust.vercel.app/>: real Solflare (`EvwEEKgC…`) created & funded `D1s6Mbed…`, Railway keeper settled it to NO, and keyless `verify`/`resolve` passed (`docs/results/m4/solflare-pass.md`) | **`npm run e2e` uses a mock Solflare** registered via Wallet Standard (`web/e2e/run.ts`) because headless Chromium cannot drive the real extension. The e2e pass verifies `pm_amm` swap (`50.0%` → `55.9%`); no swap was placed on real-Solflare market `D1s6Mbed…` before close. Wallets from people outside the team traded on `At9vQNAe…`, a separate market, not on `D1s6Mbed…`. |
| **Keeper hosting** | Always-on worker running on **Railway** (`resolution-trust-keeper` / `keeper`, wallet `HN94h9hW…`, `sleepApplication: false`), live-verified settling remote SOL, BTC, ETH, and XAU (Gold) markets and auto-voiding timed-out markets | Runs on Railway's hobby/trial tier pointed at public `https://api.devnet.solana.com` with retry/failover (`RT_RPC_FALLBACK`); **no uptime SLA**; `0` independent second-keeper settlements logged yet ([docs/keeper.md](docs/keeper.md#second-keeper-independent-watcher-setup--log)). |
| **Attack bench (`npm run bench`)** | Real compiled Solana binaries (`resolution_trust.so`, devnet-dumped `pm_amm.so` and `mpl_token_metadata.so`) executed offline in local LiteSVM across 103 scripted variants | **Synthetic accounts:** Pyth `PriceUpdateV2` accounts, collateral mint, wallets, clock, and corrupted-state bytes (`O01`–`O05`, `V09`) are written via LiteSVM `setAccount` — no Pyth/Wormhole signature check or network runs in the bench. |
| **External venue check (`/check` & `validate`)** | `/check` reads live Polymarket rules from Jupiter Prediction API at runtime (nothing stored in git); `docs/results/baseline.json` records our negative validation summary of the old composite score | Raw third-party API snapshots are omitted from the public repo due to API terms (aggregate metrics and `data/priors-v2.json` constants remain); one external venue was excluded because its API terms restrict storing and sharing data. External venues have no on-chain receipt. |

## Known limitations: read before you believe us

1. **Devnet only, test collateral, unaudited:** runs exclusively on Solana devnet with mock USDC (`mUSDC`); neither our program nor third-party `pm_amm` is audited.
2. **Void limit for single-side holders:** if a market cannot settle and is voided via `void_market`, **only LP liquidity (matched YES+NO pairs) is returned** (`9.999999` of `10` mUSDC proven on devnet markets `8nNKEcRu…` and `6FobgN7B…`). **Single-side YES or NO holders may be unable to recover their funds**, because third-party `pm_amm` has no single-side void refund instruction — only `redeem_pair` (1 YES + 1 NO → 1 USDC).
3. **Watcher assumption & 4 missed attacks:** earliest-wins settlement only compares updates actually submitted on-chain. Without an honest watcher submitting the earliest in-window update, an attacker can settle from a later in-window update and post-settlement checks still say `MATCH` (`N01`, demonstrated on devnet on `GxgTAp9D…`). Our live Railway keeper (wallet `HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6`, settling `SOL/USD`, `BTC/USD`, `ETH/USD`, and `XAU/USD` on devnet) mitigates this when online, but carries no uptime guarantee, and `N01` remains a structural property of on-chain earliest-wins. All 4 missed variants (`G05`, `N01`, `N04`, `N06`) and 3 watcher-dependent variants (`N02`, `N03`, `N05`) are listed first in [docs/bench.md](docs/bench.md).
4. **Creator-seeded demo trades & mock Solflare in e2e:** demo liquidity and earlier demo swaps come from builder/team wallets (`GM432sJm…`, `EvwEEKgC…`); automated browser e2e (`npm run e2e`) uses a Wallet Standard mock Solflare, while the real Solflare extension pass (`D1s6Mbed…`) covered create + liquidity deposit + Railway settlement + receipt without a trade before close.
5. **Wired-only feeds & third-party faucet cap:** `XAU/USD` pushes every ~35–38 s while gold markets are open (verified across 25 devnet pushes and settled end-to-end via the Railway keeper on `BnKzrA4c…`) and pauses during commodity market weekend closures; earlier observations of ~30–45 min were during closure or devnet feed pauses. `JUP/USD` and `PYTH/USD` push more slowly (~30–45 min on devnet) and remain wired-only for YES/NO settlement (`PYTH/USD` was exercised on devnet via void + LP return `6FobgN7B…`), while `SOL/USD`, `BTC/USD`, `ETH/USD`, and `XAU/USD` have all been settled end-to-end. The external `pm_amm` `mUSDC` faucet enforces a 24h daily cap (`LIMITS.md` §4).
6. **Old composite wording score failed validation:** on held-out Polymarket markets, frozen v2 achieved `AUC 0.54` (95% CI `0.45`–`0.64`) and lost to a keyword check (`docs/validation.md`). One external venue was excluded because its API terms restrict storing and sharing data. The UI replaces the score with a factual **Resolution Profile**.
7. **Remaining manual checks:** `docs/user-check.md` holds `2` async feedback responses (from `3` wallets from people outside the team that traded on `At9vQNAe…`, `docs/group-run.md`), with `0` full 15-minute think-aloud sessions on `/create` and `/check` yet; a real mobile-phone Solflare pass has not yet been recorded (desktop Solflare extension pass is verified on `D1s6Mbed…`).

---

## Try it in 60 seconds

1. **No wallet, no devnet SOL:** open <https://resolution-trust.vercel.app/> and press **Try without a wallet** to inspect the externally created receipt ([`8MiFxK8a…` ↗](https://resolution-trust.vercel.app/receipt/8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z)), the real Solflare receipt ([`D1s6Mbed…` ↗](https://resolution-trust.vercel.app/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr)), the voided + LP-returned receipt ([`8nNKEcRu…` ↗](https://resolution-trust.vercel.app/receipt/8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ)), the browser-wide [all-40 audit ↗](https://resolution-trust.vercel.app/audit), the [embed demo ↗](https://resolution-trust.vercel.app/embed-demo), [keeper status ↗](https://resolution-trust.vercel.app/status), or the [103-variant bench ↗](https://resolution-trust.vercel.app/bench).
2. **With a devnet wallet:** connect **Phantom** or **Solflare** (set to Devnet) or the throwaway browser wallet, grab **`0.08 SOL + 25 mUSDC`** in one click from our rate-limited devnet faucet (`POST /api/faucet`, live-verified fresh-wallet claim [tx `EswkjKxe…`](https://explorer.solana.com/tx/EswkjKxeQYtnrwVpbgqpKrPMVEaHjr3u92JkRYF6H6KYFezA7F6tbw5vSB9Nc8PMjKCNZZcdMQ7igk868EiuEPZ?cluster=devnet), quota & balance on [/status ↗](https://resolution-trust.vercel.app/status), [docs/faucet.md](docs/faucet.md)) or via [faucet.solana.com ↗](https://faucet.solana.com/), pick a Pyth template on `/create`, preview the rules & SHA-256 hashes, publish, trade/sell/claim/redeem on `/market/<addr>`, and verify the receipt on `/receipt/<addr>`.

### Keyless verification commands (no wallet, no API keys)

**Supported runtime:** Node `>=20.20.0` (tested on Node `v20.20.2` and GitHub Actions Node `20`; `npm ci` runs with zero `EBADENGINE` warnings) and Rust/Cargo for `cargo test`.

```bash
npm ci
solana program show GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP --url devnet   # Authority: none (permanently frozen)
npm run bench                                                                   # 103 variants / 13 classes (local LiteSVM, offline)
npm run stats                                                                   # live devnet counters & freeze status
npm run verify -- 8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z                  # re-hash rules & sources from devnet (externally created market)
npm run market -- resolve 8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z          # recompute outcome from settling Pyth update (NO, MATCH)
npm run market -- resolve 8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ          # verify voided market with LP liquidity returned (VOID, MATCH)
npm run quote -- At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo                   # pm-AMM state alongside resolution status
npm run score -- POLY-3215008                                                   # live Jupiter Polymarket rules breakdown
npm run rescore -- docs/results/scores/*/*.json                                 # offline determinism check across published snapshots
npm run validate -- --baseline                                                  # prints recorded aggregate summary of frozen v2 negative validation (raw snapshots omitted per API terms)
npm test                                                                        # 91 TypeScript tests + 13 Rust program tests
npm run typecheck                                                               # strict TypeScript check
npm run web:build                                                               # production Vite bundle
```

*Each keyless command above was re-run from a fresh clone (`git clone` + `npm ci`) with `RT_WALLET=/nonexistent` on 8 Dec 2026 and exited 0.*

<details>
<summary><strong>Verified on-chain devnet receipts, external creators &amp; multi-asset settlements</strong></summary>

- **3 wallets from people outside the team traded on `At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo`:** `DKVE1481XxA9EariYj28FdyKCkTzEhHTu4DMY15DMX6d`, `6LeK4j8MsXqSn2fdKFXBrPia8BdSedU61t2RsYTxExsX`, `DCMcLBiyQLD44kWCTTwiaTbVQrRTkY1sJdUCGJB2xVTW` (txs in [docs/group-run.md](docs/group-run.md)).
- **2 markets created & funded by wallets from people outside the team (`SOL/USD`, `20 mUSDC` LP each):** [`8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z`](https://resolution-trust.vercel.app/receipt/8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z) by `DKVE1481…` ([create tx](https://explorer.solana.com/tx/5NUarHE6cwEhkFojBhUVGxc316T639GPC9c1Tk9trnKkXrrdHSdWkiXNTGVRXFLHDWuh3mHNEgGuYvnt1WBS9B2M?cluster=devnet), [deposit tx](https://explorer.solana.com/tx/4TWi55aR9NoQR72X9Mq7bjtiMoGuMxLq73AnXGKe9RFatRbc9Uao9SwqeH5RxXsrh8XgerAnpag98dZ9kk6c9qxA?cluster=devnet), Railway keeper settled **NO**: [submit tx](https://explorer.solana.com/tx/3kKwRbdHEmUDJrgy84qzSW7fFZnufzZ5Y29Ei3SvP3v5fadR7EM6eXNTNc7VPVi41stTvqTgNeP2ghcEQ5naVF17?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/4GKTWaeCAaUq2yk5x8rNuwSuh4dRqUWyozm8neTwXRQ8pUTjmjSrn4qvyJXZmv6k85q2BJokv4RF5WeG56tU84b4?cluster=devnet), `MATCH` / `8/8` receipt API `verified: true`) and [`26HWu8aNkUKZD1b9y8syoSoiVzgQ936ANhAXNrweg3Z4`](https://resolution-trust.vercel.app/market/26HWu8aNkUKZD1b9y8syoSoiVzgQ936ANhAXNrweg3Z4) by `DCMcLBiy…` ([create tx](https://explorer.solana.com/tx/3nyMKznVd7Xt6z5fsa1c1Ce7krzxQdChgzV16NqwKvVuvEzMVG8wQLaGHfZ8vKwgTBFiTureeooSsgDsRf9JVLe7?cluster=devnet), [deposit tx](https://explorer.solana.com/tx/3s6Da6rRaVJnkYUVwdVDdaoR7AmTi1rvGpPh89Y5Xg42DJty4QVmKvLbJeDGV7GJyqYhhDPsNnt2aMMPMXnNEscX?cluster=devnet)); full details in [docs/group-run.md](docs/group-run.md).
- **SOL/USD (real Solflare on Vercel → Railway keeper NO):** [`D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr`](https://resolution-trust.vercel.app/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr) ([create tx](https://explorer.solana.com/tx/3i2kNQawHfxsCu4YeZSrSNTGk1tssS4sYdg2d4Yv6TEjdXvH48ZWJobtBwDTq2sgfPrC72kbcSuj51btRjqEsRaB?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/2L1cFe1eU2PsaGXmtxMJbywRN3dvH2ahGGmyrz9V5tpKqWj6dxqsFp82E58SkxGSSRLSdjRBEWBPYskTiXXo8GPr?cluster=devnet))
- **SOL/USD (full trade + sell + Railway keeper YES + claim winnings):** [`HQN61GvPuRmyKkFx7DoP1bwGQuSv3kqxBoUNupLuNyqx`](https://resolution-trust.vercel.app/receipt/HQN61GvPuRmyKkFx7DoP1bwGQuSv3kqxBoUNupLuNyqx) ([submit tx](https://explorer.solana.com/tx/2cwnTCDR2CK7Drp8FU1x1Y1ELA2bVYSZB2bUxJ9MMTubRV7NVu4N4EPq6wYHhP2bP5VTdrjgU62QA4ZH3KLaoed7?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/636y2fd4D57gHjbribvs2LmcbpP66kjx4gFM8ozh6jNKz4wU3aPTgMMPanCspX3yyquSGEgVxvHdhimT5Z1YqpEA?cluster=devnet), [claim tx](https://explorer.solana.com/tx/65i6RJGv9Jd9WgiTSbpYeG6i35fks3xAQWAkcMKu7uQFLoRJxMrT8R17LHfsNPqgzKhJU6GMQ5aRipnK7rZgsjf6?cluster=devnet))
- **BTC/USD (Railway keeper NO):** [`GHzTxT5fqeb78Tsrq6zW5qMNSaYMtSHe9cBdD8QRfJZi`](https://resolution-trust.vercel.app/receipt/GHzTxT5fqeb78Tsrq6zW5qMNSaYMtSHe9cBdD8QRfJZi) ([create tx](https://explorer.solana.com/tx/5hedKekXTsvTM1KQQpgbBJxnWstn8hX4puUq8twYXbh6ZVbGTPxFhabRyuViqcginKy6s2yLuJg1RcWV59cMguRL?cluster=devnet), [submit tx](https://explorer.solana.com/tx/3AozocY72GBgVA1xMDGNiKY4cVSomKYnm1KqnoFkaQ9iQ9v97hPpDAEPkgPmk4x7atDRGrirUvaVAD8PS7X7rhCc?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/5xsbsRpknaWFTx5XWRe8vhsQ5SgaFbqvA3QWXyrEiKgnJcdJqM5Rb4A9eKSFJSLsXww8AizbWxvTL8zioEWgUx6Z?cluster=devnet))
- **ETH/USD (Railway keeper YES):** [`HMHrgU2jRTDJUMN2ejUQMExNAHRV9pWPrQBCR7o6GcJx`](https://resolution-trust.vercel.app/receipt/HMHrgU2jRTDJUMN2ejUQMExNAHRV9pWPrQBCR7o6GcJx) ([create tx](https://explorer.solana.com/tx/cNT3r9XWz93Ftg4PaNkCPgkNPbHFS826scVN3kwugbfZNbn44p5qj9MHRTwLSfNyMHvB9v3KDY7tzTDddJ9kjFM?cluster=devnet), [submit tx](https://explorer.solana.com/tx/56tKe6cYMyVaG3KsGMUPTP9D8iMTC7aKsKYwZY9uymWUXtsTCEiHovtpWjqxDJrhoHTcMVjw4wVZ9vAVzM3Fi7Po?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/5DwBoTbbRwMatGaqd2TjfnfQhPKiovqQF1uuqh7N31aeoPG8GqSkX1drbqeeFuFhz8M8qsb4ixj1du8ksP8rPzp1?cluster=devnet))
- **XAU/USD (Gold — Railway keeper YES):** [`BnKzrA4cAfFzYb1MfBz8pT3ABY9yoUWZZR5Yod3DHKz8`](https://resolution-trust.vercel.app/receipt/BnKzrA4cAfFzYb1MfBz8pT3ABY9yoUWZZR5Yod3DHKz8) ([create tx](https://explorer.solana.com/tx/4ngXab7KprY5CMx7nGW2SvAPutUxUMCQ156KByNZjHSTP1czqS3EoQbprAdqpX5SAA8fjquQnFR7QanvEa1o53GK?cluster=devnet), [submit tx](https://explorer.solana.com/tx/5T9weS1WTEx7LWbouPoTRyzZw4MVFcMk4V13DfTbPjX6XkDx8z51kgd67EL5eMDAQ2nxosbqEQSL1GLEs4ceikWJ?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/3WgwqbsuoLxRZzF1fcPYcXq1bTX1ZLk8S7kigzcudo2An5rkoDjqtqQxkWXnj8C45yHDGcoNaxDdxVr9RixeGNWs?cluster=devnet)). `XAU/USD` pushes every ~35–38 s while gold markets are open (`BnKzrA4c…` used a `300 s` window and settled `+17 s` after event time during open Tuesday gold hours) and pauses during commodity market weekend closures.
- **Voided + LP liquidity returned (PYTH/USD Railway auto-void):** [`6FobgN7BurzKHbXt7rG7ypSsZ8Ai2TNsj68tioadXmj1`](https://resolution-trust.vercel.app/receipt/6FobgN7BurzKHbXt7rG7ypSsZ8Ai2TNsj68tioadXmj1) (`9.999999` of `10.000000` mUSDC returned — [void tx](https://explorer.solana.com/tx/3cB25WNGB7GDiGgin533rgHk3QqgWvGW7N1MVMExqRqM8pVyB1MdNQm9KgohscX6ZRhF42fE7fuEJRjhwe9pydgj?cluster=devnet), [claim tx](https://explorer.solana.com/tx/dPKZ4foJiDVUWXnwZpGFKicgFDSfN8AQj75dG14dVYN1ieQ8QfDWGTepaN99RU5ZZwP8zGW1aXKRyLJz3XDQLwF?cluster=devnet), [redeem tx](https://explorer.solana.com/tx/38YjvJHPLSP72GupN2tJMMiDHXJ6mc3YwKJeepqpP2jRfdUmisXzAuca4PbBzyLgczSjNTk7jbapQaoEjDBDhrbu?cluster=devnet)); earlier SOL/USD void receipt: [`8nNKEcRu…`](https://resolution-trust.vercel.app/receipt/8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ).

</details>

---

## Why Solana

Self-settling prediction markets with cryptographic receipts require three primitives in one atomic transaction: cheap account creation so every market can store its `Record`, `Evidence`, and `pm_amm` accounts on-chain before the event; synchronous CPI composition so a frozen PDA (`6gHUw4Sh…`) owns the `pm_amm` market authority and executes settlement or accrual without human signers; and on-chain Pyth `PriceUpdateV2` push accounts readable directly inside the settlement instruction with zero API keys or off-chain relays. Solana's upgradeable loader also lets us permanently revoke upgrade authority (`Authority: none`, [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet)), turning "no one can edit committed rules" into an on-chain fact anyone can verify with `solana program show`.

## Best use of pm-AMM

Resolution Receipts uses **PREDICT pm-AMM** (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`) across the entire market lifecycle — from PDA-owned initialization and time-decayed reserve quoting through settlement, winning claims, and voided LP liquidity recovery — while removing creator/admin override risk by locking `pm_amm` resolution authority strictly to our frozen program PDA (`6gHUw4ShktfWy6hwA2NC5G2YbnLkrei9B44iRtgoxmxe`, `Authority: none`). Full transaction log and verification outputs live in [docs/verification-report.md](docs/verification-report.md).

<details>
<summary><strong>pm-AMM instructions used &amp; observed Solana devnet transactions (7 instruction groups)</strong></summary>

| pm-AMM instruction | How Resolution Receipts uses it | Observed devnet transaction(s) |
|---|---|---|
| `initialize_market` | Invoked via PDA-signed CPI inside `create_market` after validating rules/sources SHA-256 hashes, strike, window, and future `end_ts`; binds market authority to our PDA | Real Solflare `D1s6Mbed…` [create tx](https://explorer.solana.com/tx/3i2kNQawHfxsCu4YeZSrSNTGk1tssS4sYdg2d4Yv6TEjdXvH48ZWJobtBwDTq2sgfPrC72kbcSuj51btRjqEsRaB?cluster=devnet) · full-flow `HQN61GvP…` [create tx](https://explorer.solana.com/tx/3MGLtbUoU8ZN8Wsu6Q7szuyV2BMewzmtXo1Q6rsvnZbqfhzMjsoFKV6okDveFX2JroVkuxzhKo6dzVfJbd4TXsu6?cluster=devnet) |
| `deposit_liquidity` | Creator seeds initial `mUSDC` pool liquidity at 50/50 immediately after commitment | `D1s6Mbed…` [deposit tx](https://explorer.solana.com/tx/25JFmypuPPaunELYS5DCqcukefThzkuYNKSCc5xVcjPCTx6GoW5CVFUk5guKFFypt1EgKcTiozGJgttTfvpctcZH?cluster=devnet) · `HQN61GvP…` [deposit tx](https://explorer.solana.com/tx/EWjAYpoC8LJLozYeCQmoGA5LgiatXBQB5s946vYPF8Jd6fwEPQTHMUxboMkHbrrMR2N4DWEEseBBrjtADdZDZRq?cluster=devnet) |
| `swap` (`usdcToYes` / `usdcToNo`) | Buy YES or NO priced against live accrued reserves (`accruedReserves`, scaling reserves by $\sqrt{(T-t)/(T-t_0)}$ to avoid `SlippageExceeded 6007`) + plain-language ticket sentence (`src/ticket.ts`) | `HQN61GvP…` [buy YES](https://explorer.solana.com/tx/5YuWraEdgevwKX8B48hY68ogwQSmZ9fziux9eHprRCnbom2QdxeWr9wo2wrufGqomhjSWKHCFD1i9VVoBLsKAUfK?cluster=devnet) (`3 mUSDC → 5.385606 YES`), [buy NO](https://explorer.solana.com/tx/5QEBzCLLM3zqPBgwoUk59ZAN5fRP27EuDRW4XyT9VyrZJpuDKyFtbSxdVWdJF1hoFNszdsWQdhpjxsvfHkyBLgAm?cluster=devnet) (`2.5 mUSDC → 5.391246 NO`) · `At9vQNAe…` [buy YES](https://explorer.solana.com/tx/5RVrXtjMGaCG2Zy6WTZyydc9teVmxgzmFZziP6V84xjAEq5DetmrjQc8msmiXvHZJ1bFxF8kbnRi8bEnVi63TJJu?cluster=devnet) |
| `swap` (`yesToUsdc` / `noToUsdc`) | Sell YES or NO shares before expiry via closed-form `estimateSellOutput` (net of 2% fee, verified against `pm_amm.so`) | `HQN61GvP…` [sell YES tx](https://explorer.solana.com/tx/e6mxT5CF6WVDZNpE1Cg9DQgK7Y4oeJ1qsoSdhhJYULaE7hyp7u1nr6ph5wTk5VfoqE4MoPzjPK8xsV9DnS5VAnP?cluster=devnet) (`1.000000 YES → 0.480822 mUSDC` vs `0.4809` quote) |
| `resolve_market` | Invoked via PDA-signed CPI inside `finalize` using the earliest in-window Pyth update; direct creator calls fail with `Unauthorized (6008)` | `HQN61GvP…` [finalize YES](https://explorer.solana.com/tx/636y2fd4D57gHjbribvs2LmcbpP66kjx4gFM8ozh6jNKz4wU3aPTgMMPanCspX3yyquSGEgVxvHdhimT5Z1YqpEA?cluster=devnet) · `D1s6Mbed…` [finalize NO](https://explorer.solana.com/tx/2L1cFe1eU2PsaGXmtxMJbywRN3dvH2ahGGmyrz9V5tpKqWj6dxqsFp82E58SkxGSSRLSdjRBEWBPYskTiXXo8GPr?cluster=devnet) · creator override refused [tx](https://explorer.solana.com/tx/7tGGjAriKiFDJSkexXcVdnsu2oFTupyqtESJ7pzKR6gkxwXdZfxBau1RGDXu9EJwbgtbsutZjWneFk9et2hHffw?cluster=devnet) |
| `claim_winnings` | Burns YES + NO atomically post-settlement and pays `1 mUSDC` per winning share (claiming with only losing shares burns them for `0 mUSDC`; pre-settle, swapped-mint, and double claims all fail on-chain) | `HQN61GvP…` [claim tx](https://explorer.solana.com/tx/65i6RJGv9Jd9WgiTSbpYeG6i35fks3xAQWAkcMKu7uQFLoRJxMrT8R17LHfsNPqgzKhJU6GMQ5aRipnK7rZgsjf6?cluster=devnet) (`+4.385606 mUSDC` exact 1:1 payout); pre-settle [`4zNqhvDh…`](https://explorer.solana.com/tx/4zNqhvDhjf34Pv1U1kdBpyuE5p2gQwaGBxmxvhC9P6PtYJyD3VDagze7qDsghFqxzhsRSSgkH3a4yDEn6kvQxQV8?cluster=devnet), swapped-mint [`52db4FNa…`](https://explorer.solana.com/tx/52db4FNaC6wJg7pbQjYUut6GWcMyioM5CoWao5Pa6EsmEQvfKmCDps9hZNBbSR9ofhCNvP6y9ige4B5iKJTvfPhV?cluster=devnet), double-claim [`3HGTas5Z…`](https://explorer.solana.com/tx/3HGTas5ZTd5dxyDKERmpVekrDDUWSJt85Hi8gc9YiDho7q3ws2nphWQ1fxxnEVmwgRcRhNNMx8A1unZVS8eV5jV9?cluster=devnet) |
| `accrue`, `claim_lp_residuals`, `redeem_pair` | On timed-out markets with no valid Pyth update, `void_market` seals `outcome = VOID` and CPIs into `pm_amm::accrue` so LPs withdraw residuals and burn matched YES+NO pairs for `mUSDC` | `6FobgN7B…` (`9.999999 / 10.000000 mUSDC` returned): [void+accrue](https://explorer.solana.com/tx/3cB25WNGB7GDiGgin533rgHk3QqgWvGW7N1MVMExqRqM8pVyB1MdNQm9KgohscX6ZRhF42fE7fuEJRjhwe9pydgj?cluster=devnet), [claim](https://explorer.solana.com/tx/dPKZ4foJiDVUWXnwZpGFKicgFDSfN8AQj75dG14dVYN1ieQ8QfDWGTepaN99RU5ZZwP8zGW1aXKRyLJz3XDQLwF?cluster=devnet), [redeem](https://explorer.solana.com/tx/38YjvJHPLSP72GupN2tJMMiDHXJ6mc3YwKJeepqpP2jRfdUmisXzAuca4PbBzyLgczSjNTk7jbapQaoEjDBDhrbu?cluster=devnet) · `8nNKEcRu…` (`9.999999 / 10` mUSDC) |

</details>

### Observed pm-AMM price movement & void recovery

- **Live implied-probability movement (devnet):** `At9vQNAe…` opened at `50.0%`, reached `55.2%` across 3 builder swaps, and now trades at `50.19%` YES (`49.81%` NO) across 7 on-chain swaps — 3 builder swaps, 1 team Solflare swap, and 3 wallets from people outside the team trading both YES and NO ([docs/group-run.md](docs/group-run.md), verified via `npm run quote -- At9vQNAe…`); `6VTtK86W…` moved `50.0% → 54.4%` across 4 builder swaps; `HQN61GvP…` moved `50.0% → 48.2%` across buy YES, buy NO, and sell YES; `npm run e2e` verified live browser swap movement `50.0% → 55.9%` on `/market/<addr>` (and all live YES prices surface on `/`, `/markets`, and `<rt-market>` directly from decoded `pm_amm` reserves via `pmYesPrice`).
- **Void & LP return path (with honest limit):** When no valid Pyth update lands before `end_ts + window_secs`, `void_market` invokes `pm_amm::accrue` after the 60 s grace period and locks `record.outcome = VOID`. LPs recover ~100% of matched liquidity (`9.999999 / 10.000000 mUSDC`, `0.000001` fixed-point rounding dust, proven on `8nNKEcRu…`, `6FobgN7B…`, and bench `V01`). Because third-party `pm_amm` exposes `redeem_pair` (1 YES + 1 NO → 1 mUSDC) and no unilateral single-side refund, unbalanced single-side YES or NO holders on a voided market may be unable to recover their funds — surfaced at the top of this README and before the first buy on `/market/<addr>`. See [docs/verification-report.md](docs/verification-report.md) for all logs and Explorer links.

## Docs & decisions log

- **[JUDGES.md](JUDGES.md)** — claim-by-claim commands, expected outputs, evidence links, and status (including Claim 16 CI green and Claim 17 no-admin-override / frozen authority).
- **[LIMITS.md](LIMITS.md)** — full limits of live data, devnet, test collateral, keeper uptime, single-side pm-AMM void limits, and unbuilt features.
- **[docs/reliability.md](docs/reliability.md)** — every devnet market (`40` markets: `37` terminal [`31` settled + `6` voided], `3` open), settler attribution, window-end-to-settlement latency, and classification of all `6` voids with tx evidence.
- **[docs/bench.md](docs/bench.md)** — category definitions (`REFUSED`, `FLAGGED`, `HANDLED`, `NEEDS_WATCHER`, `MISSED`), 13 distinct classes / 103 variants in local LiteSVM, "Bad news first", and bench limits.
- **[docs/decisions.md](docs/decisions.md)** — dated incident & architecture log (Pyth update selection & Hermes 401, earliest-wins & demonstrated attack, duplicate-data bug, failed composite score, receipt reframing, void/timeout path).
- **[docs/integrate.md](docs/integrate.md)** — `<rt-market>` custom element (`/embed.js` + `/embed-demo`), `GET /api/receipt/<market>` live ticket fields, and zero-trust TypeScript helpers (`createMarket`, `readMarket`, `buildReceipt`).
- **[docs/faucet.md](docs/faucet.md)** — Production-only Vercel + Upstash KV devnet faucet design, limits (`1/wallet/24h`, `10/IP/day`, `40/day` KV-adjustable cap), no-redeploy kill switch, and verified fresh-wallet claim ([tx `EswkjKxe…`](https://explorer.solana.com/tx/EswkjKxeQYtnrwVpbgqpKrPMVEaHjr3u92JkRYF6H6KYFezA7F6tbw5vSB9Nc8PMjKCNZZcdMQ7igk868EiuEPZ?cluster=devnet)).
- **[docs/keeper.md](docs/keeper.md)** — how the permissionless keeper works, exact steps to run an independent **Second keeper**, and the settler-attribution log template.
- **[docs/verification-report.md](docs/verification-report.md)** — fresh-clone suite, live devnet lifecycle (trade, sell, claim, void, manual claim attacks), and live Vercel Playwright audit.
- **[docs/sources.md](docs/sources.md)** — verified external URLs, protocol specs, APIs, and licenses cited in this README.
- **[docs/reuse-audit.md](docs/reuse-audit.md)** — code origin, declared author reuse, and third-party dependency audit.
- **[docs/design-system.md](docs/design-system.md)** — Archival Folio UI token system, loading states, animations, and responsive components ([docs/design-research.md](docs/design-research.md), `docs/evidence/ui/`).
- **[docs/validation.md](docs/validation.md)** — pre-registered M3 validation of frozen v2, misses one by one, and baseline comparison.
- **[docs/demo-script.md](docs/demo-script.md)** & **[docs/technical-script.md](docs/technical-script.md)** — pitch and technical walkthrough scripts matched to live commands and transactions.
- **[docs/group-run.md](docs/group-run.md)** — verified devnet trade & market-creation log from wallets from people outside the team (`3` traders on `At9vQNAe…`, `2` creators on `8MiFxK8a…` & `26HWu8aN…`).
- **[docs/user-check.md](docs/user-check.md)** — protocol and log for real external feedback (`2` async external responses recorded; `0` full 15-minute think-aloud sessions yet).

<details>
<summary><strong>All commands (keyless verification + interactive / devnet write commands)</strong></summary>

Keyless / offline commands (all verified in the fresh-clone run):
```bash
npm run bench                                      # offline local LiteSVM attack bench (13 classes / 103 variants)
npm run stats [-- --json]                          # live devnet counters & program freeze status
npm run verify -- <MARKET_ID>                      # re-hash rules/sources and verify anchored scores
npm run market -- resolve <PM_AMM_MARKET>          # read-only on settled/voided market (recompute outcome vs rule)
npm run quote  -- <PM_AMM_MARKET>                  # pm-AMM price alongside score/status
npm run score  -- POLY-3215008                     # live Jupiter Polymarket wording/venue breakdown
npm run rescore -- docs/results/scores/*/*.json    # offline determinism check across published snapshots
npm run validate [-- --baseline]                   # offline validation of frozen v2 on held-out set
npm test                                           # 91 TS tests + 13 Rust program tests
npm run typecheck                                  # TypeScript strict check
npm run web:build                                  # build web/dist for Vercel
```

Interactive / devnet write commands (require a browser or funded devnet wallet at `~/.config/solana/id.json` / `RT_WALLET`):
```bash
npm run web:dev                                    # start the web UI locally on http://localhost:5173
npm run e2e                                        # headless Chromium e2e against devnet (uses mock Solflare + builder SOL)
npm run market -- create --minutes 6               # devnet: commit rules (300s default window), create pm-AMM market, add liquidity
npm run market -- void <PM_AMM_MARKET>             # devnet: void timed-out market and return LP liquidity as mUSDC
npm run keeper                                     # permissionless watcher: submit earliest update, finalize, or void after timeout
npm run trade  -- <PM_AMM_MARKET> yes|no 5         # buy on pm-AMM (3% max slippage vs accrued quote)
npm run attack -- <name> <PM_AMM_MARKET>           # send adversarial tx to devnet (docs/attacks.md)
```

**No command requires a Hermes key or any third-party API key.**

</details>

## Deployed (Solana devnet)

| Component | Address |
|---|---|
| Resolution Trust program | `GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP` (upgraded 6 Dec 2026 with `void_market`, tx `5HSkSzae…`; **upgrade authority permanently frozen**, `Authority: none`, [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet)) |
| PREDICT pm-AMM program | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| Pyth push accounts (devnet) | **Settled end-to-end:** `SOL/USD` `7UVimffx…`, `BTC/USD` `4cSM2e6r…`, `ETH/USD` `42amVS4K…`, `XAU/USD` `2uPQGpm8…` · **Wired:** `JUP/USD` `7dbob1ps…`, `PYTH/USD` `8vjchtMu…` (`PYTH/USD` void + LP return verified; `src/constants.ts`) |
| Railway always-on keeper wallet (public key only) | `HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6` (`config/keepers.json`; secret stored only in Railway `RT_KEEPER_KEY_JSON`) |
| Earlier local dev keeper wallet (public key only) | `BhEhgQG5uwFwF4dv8ApSYcFo8LpAFFYqCdzneW7te1iu` (`config/keepers.json`) |
| Devnet faucet wallet (public key only, convenience service) | `H6MJpkzo7RA8jwe5N6KHWYnC2BTfBJNaanJtLbBbTLMP` (Vercel Production secret `RT_FAUCET_KEY_JSON`; verified fresh-wallet claim [tx `EswkjKxe…`](https://explorer.solana.com/tx/EswkjKxeQYtnrwVpbgqpKrPMVEaHjr3u92JkRYF6H6KYFezA7F6tbw5vSB9Nc8PMjKCNZZcdMQ7igk868EiuEPZ?cluster=devnet)) |

## What is new vs. open-source reuse

All program, bench, keeper, embed widget (`<rt-market>`), browser `/audit` verifier, and UI code in this repo was written during the hackathon. No third-party project code was copied. Third-party libraries, fonts, binaries and datasets are listed below (see [docs/reuse-audit.md](docs/reuse-audit.md)).

- **Reused from the author's own `closed-door` project** (`Emmanuel Olagbemisoye`, personal hackathon repo, `private: true`): two CSS primitives in `web/src/style.css` — the double-bordered rubber-stamp treatment (`.stamp`, radial ink mask, `rt-thump` spring keyframe) and the horizontal `clip-path` `rt-line-in` reveal keyframe used for rule-hash wipes and staggered receipt checks.
- **Typography (SIL Open Font License 1.1):** `Newsreader` (Production Type), `DM Sans` (Colophon Foundry), and `IBM Plex Mono` (IBM), loaded from Google Fonts in `web/index.html`.
- **Icons (MIT License):** [Tabler Icons](https://tabler.io/icons) rendered as inline SVGs in `web/src/ui.ts` (zero runtime icon package).
- **PREDICT pm-AMM & `@pm-amm/sdk`** (MIT, <https://github.com/sparkfun-labs/pm-amm>): on-chain AMM program invoked via CPI, SDK for quotes/swaps/liquidity withdrawal, and `bench/fixtures/pm_amm.so` (dumped once from devnet so `npm run bench` runs offline; see `bench/fixtures/README.md`).
- **Metaplex Token Metadata** (`bench/fixtures/mpl_token_metadata.so`, open source): dumped once from devnet because `pm_amm`'s `initialize_market` CPIs into it during offline bench runs.
- **Pyth Network** (`PriceUpdateV2` receiver account layout): decoded directly in Rust and TypeScript; no Pyth vendor SDK copied.
- **LiteSVM** (`litesvm`, MIT/Apache-2.0): local Solana VM used by `npm run bench`.
- **Wallet Standard** (`@wallet-standard/app`, `@wallet-standard/features`, `@solana/wallet-standard-features`): standard browser wallet discovery/signing interface used to connect Solflare without bundling a vendor adapter.
- **Standard dependencies:** `@anchor-lang/core`, `@solana/web3.js`, `@solana/spl-token`, `@noble/hashes`, `buffer`, `vite`, `tsx`, `typescript`, `playwright-core`.
- **External market data & API terms:** live read-only `/check` queries Jupiter Prediction API (`api.jup.ag/prediction/v1`) for Polymarket markets at runtime without storing responses in git. Raw third-party Polymarket Gamma and Jupiter API snapshots are omitted from the public repository due to API terms (`LIMITS.md` §1); only aggregate summary constants (`data/priors-v2.json`, `data/validation/manifest.json`, `docs/results/baseline.json`) and our own on-chain Solana devnet snapshots (`docs/results/scores/rt_*`) are committed. One external venue was excluded because its API terms restrict storing and sharing data.
