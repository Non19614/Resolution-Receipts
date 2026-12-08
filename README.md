# Resolution Receipts

<!-- **Launch self-settling Pyth price markets with a receipt anyone can recompute. No creator, admin or anyone else can set the price: it comes from a verified Pyth price inside a window committed in advance, on a program with no upgrade authority.** -->
**Run a price pool without trusting the admin. The rules are locked on-chain before anyone joins, and anyone can check the payout afterward.**

Polymarket and Kalshi serve public, curated markets, not a group's own private pool with a rule fixed before anyone joins. Pick an asset, strike, and UTC time on Solana devnet; our frozen program (Authority: none) locks the rule hash and pm-AMM resolution authority before trading starts, and settlement uses a verified in-window Pyth price — so anyone can recompute the receipt afterward without trusting the creator or our servers. Scope today is strictly above-or-below price questions at a fixed UTC time across six Pyth feeds (SOL, BTC, ETH, XAU settled end-to-end; JUP, PYTH wired) — touch ("at any point") and non-price questions are not supported yet.

[Live demo ↗](https://resolution-trust.vercel.app/) · [Demo video ↗](https://youtu.be/w2Vtw_7T8r8) · [Keeper status ↗](https://resolution-trust.vercel.app/status) · [Attack bench](docs/bench.md) · [Verification report](docs/verification-report.md) · [Judge checklist](JUDGES.md) · [Decisions log](docs/decisions.md)

Solana devnet · PREDICT pm-AMM · Pyth · Node `>=20.20.0` · CI green ([run `47993139811`](https://github.com/Non19614/Resolution-Receipts/actions/runs/47993139811))

> **Warnings (read before using):**
> - **Watcher needed for earliest-wins (`N01`):** The earliest verified in-window Pyth price should decide, which needs one honest watcher; without one, an attacker can settle from a later real in-window Pyth price (attack `N01`, listed first in [docs/bench.md](docs/bench.md)). Operationally, the honest watcher is our live Railway keeper (wallet `HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6`), which settles `SOL/USD`, `BTC/USD`, `ETH/USD`, and `XAU/USD` on devnet; it carries no uptime SLA, and `N01` remains a structural property of on-chain earliest-wins (listed first in [docs/bench.md](docs/bench.md)).
> - **Single-side void loss:** If no valid Pyth update lands in the settlement window and the market is voided, only LP matched YES+NO pairs return via third-party pm-AMM. **Single-side YES or NO holders may lose their funds** because pm-AMM has no single-side void refund.
> - **Devnet only & unaudited:** Runs on Solana devnet with mock collateral (`mUSDC`). Neither our program nor third-party `pm_amm` is audited.

---

## Who decided?

A trading group's admin runs a weekly "SOL above $X by Friday 5pm" pool. At 5:01 two members post different prices from different exchanges, and someone says the admin picked the one he wanted. Nobody can prove otherwise because the price source, the minute and who calls it were never fixed.

*Illustrative scenario, not a real event.*

The problem was operator discretion: nothing stopped the admin from picking a convenient screenshot after the fact, and nobody could verify the call afterward.

## What this does

Built for **any group, community, or app** to run self-settling price markets without trusting an admin to pick the settlement price. Pick an asset, strike, and UTC time. Resolution Receipts commits the rules text and Pyth price-source specification as SHA-256 hashes on Solana before the event and locks pm-AMM resolution authority to our permanently frozen program PDA (`Authority: none`). **No creator, admin, or anyone else can set the price or resolve by hand** — any direct admin `resolve_market` call is refused on-chain (`Unauthorized 6008`), and no rule-editing instruction exists (`InstructionFallbackNotFound 101`).

Settlement uses the earliest valid in-window Pyth update anyone submits, finalized after a 60 s correction delay. **Anyone can recompute the receipt** from the committed rule and on-chain price — in the browser, via `GET /api/receipt/<market>`, or with one keyless CLI command — without trusting the creator or our servers.

**Embedding paths (tested today):** Designed to be embedded; **link previews (unfurls) in chat are the only chat integration built today** — there is no chat bot, mini-app, or in-chat execution, and no external integrators or production apps exist yet. Tested paths in this repo:
- **Chat link previews:** `/market/<addr>` and `/receipt/<addr>` unfurl in Telegram, Discord, and X via `api/preview.ts` (live-verified on Vercel).
- **Receipt JSON API:** `GET /api/receipt/<market>` returns the recomputed checks as CORS-enabled JSON (live-verified `HTTP 200` on Vercel + `test/api-receipt.test.ts`).
- **TypeScript helpers:** `createMarket`, `readMarket`, and `buildReceipt` documented with tested code in [docs/integrate.md](docs/integrate.md).

## FAQ: What if the price update never arrives?

If no valid Pyth update is recorded before `end_ts + window_secs`, then after a **60 s grace period** anyone (including the permissionless keeper) can call `void_market`. That permanently seals `outcome = VOID` on-chain so pm-AMM can never pay YES or NO, and triggers `pm_amm::accrue` so LPs can reclaim matched YES+NO pairs as `mUSDC` (`9.999999` of `10.000000` mUSDC observed on devnet markets `8nNKEcRu…` and `6FobgN7B…`). **Single-side limit:** third-party `pm_amm` has no single-side void refund instruction — only `redeem_pair` (1 YES + 1 NO → 1 mUSDC) — so single-side YES or NO holders may be unable to recover their funds on a voided market.

## What is real and what is simulated

| Area | What is real | What is simulated, test-only, or limited |
|---|---|---|
| **Chain & money** | Real Solana devnet transactions, frozen upgrade authority (`Authority: none`, [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet)), real PREDICT `pm_amm` CPIs, real Pyth devnet push feeds | **Devnet only.** Mock collateral (`mUSDC` from the pm-AMM faucet) and devnet SOL have zero real value. Neither Resolution Trust nor pm-AMM is audited. |
| **Market volume & trades** | **3 external wallets** (`DKVE1481…`, `6LeK4j8M…`, `DCMcLBiy…`) traded both YES and NO on `At9vQNAe…`, and **2 external creators** created & funded their own markets (`8MiFxK8a…` by `DKVE1481…` and `26HWu8aN…` by `DCMcLBiy…`; txs in [docs/group-run.md](docs/group-run.md)), alongside real on-chain pm-AMM swaps on devnet (`6VTtK86W…` and e2e test markets) | **Creator-seeded trades:** all earlier demo liquidity (10–50 mUSDC) and earlier demo swaps (`6VTtK86W…` 4 swaps, `At9vQNAe…` 3 builder swaps + 1 team Solflare swap) were placed by team wallets (`GM432sJm…`, `EvwEEKgC…`). |
| **Browser wallet pass vs. Playwright e2e** | **Real Solflare extension pass** on <https://resolution-trust.vercel.app/>: real Solflare (`EvwEEKgC…`) created & funded `D1s6Mbed…`, Railway keeper settled it to NO, and keyless `verify`/`resolve` passed (`docs/results/m4/solflare-pass.md`) | **`npm run e2e` uses a mock Solflare** registered via Wallet Standard (`web/e2e/run.ts`) because headless Chromium cannot drive the real extension. The e2e pass verifies pm-AMM swap (`50.0%` → `55.9%`); no swap was placed on real-Solflare market `D1s6Mbed…` before close. External wallets traded on `At9vQNAe…`, a separate market, not on `D1s6Mbed…`. |
| **Keeper hosting** | Always-on worker running on **Railway** (`resolution-trust-keeper` / `keeper`, wallet `HN94h9hW…`, `sleepApplication: false`), live-verified settling remote SOL, BTC, ETH, and XAU (Gold) markets and auto-voiding timed-out markets | Runs on Railway's hobby/trial tier pointed at public `https://api.devnet.solana.com` with retry/failover (`RT_RPC_FALLBACK`); **no uptime SLA**. |
| **Attack bench (`npm run bench`)** | Real compiled Solana binaries (`resolution_trust.so`, devnet-dumped `pm_amm.so` and `mpl_token_metadata.so`) executed offline in local LiteSVM across 103 scripted variants | **Synthetic accounts:** Pyth `PriceUpdateV2` accounts, collateral mint, wallets, clock, and corrupted-state bytes (`O01`–`O05`, `V09`) are written via LiteSVM `setAccount` — no Pyth/Wormhole signature check or network runs in the bench. |
| **External venue check (`/check` & `validate`)** | `/check` reads live Polymarket/Kalshi rules from Jupiter Prediction API; `npm run validate` reproduces our negative validation of the old composite score | Validation snapshots (`data/`) were captured once on 5 Dec 2026 so `npm run validate` runs offline. External venues have no on-chain receipt. |

## Known limitations: read before you believe us

1. **Devnet only, test collateral, unaudited:** runs exclusively on Solana devnet with mock USDC (`mUSDC`); neither our program nor third-party `pm_amm` is audited.
2. **Void limit for single-side holders:** if a market cannot settle and is voided via `void_market`, **only LP liquidity (matched YES+NO pairs) is returned** (`9.999999` of `10` mUSDC proven on devnet market `8nNKEcRu…`). **Single-side YES or NO holders may be unable to recover their funds**, because third-party `pm_amm` has no single-side void refund instruction — only `redeem_pair` (1 YES + 1 NO → 1 USDC).
3. **Watcher assumption & 4 missed attacks:** earliest-wins settlement only compares updates actually submitted on-chain. Without an honest watcher submitting the earliest in-window update, an attacker can settle from a later in-window update and post-settlement checks still say `MATCH` (`N01`, demonstrated on devnet on `GxgTAp9D…`). Our live Railway keeper (wallet `HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6`, settling `SOL/USD`, `BTC/USD`, `ETH/USD`, and `XAU/USD` on devnet) mitigates this when online, but carries no uptime guarantee, and `N01` remains a structural property of on-chain earliest-wins. All 4 missed variants (`G05`, `N01`, `N04`, `N06`) and 3 watcher-dependent variants (`N02`, `N03`, `N05`) are listed first in [docs/bench.md](docs/bench.md).
4. **Creator-seeded demo trades & mock Solflare in e2e:** demo liquidity and earlier demo swaps come from builder/team wallets (`GM432sJm…`, `EvwEEKgC…`); automated browser e2e (`npm run e2e`) uses a Wallet Standard mock Solflare, while the real Solflare extension pass (`D1s6Mbed…`) covered create + liquidity deposit + Railway settlement + receipt without a trade before close.
5. **Wired-only feeds & third-party faucet cap:** `XAU/USD` pushes every ~35–38 s while gold markets are open (verified across 25 devnet pushes and settled end-to-end via the Railway keeper on `BnKzrA4c…`) and pauses during commodity market weekend closures; earlier observations of ~30–45 min were during closure or devnet feed pauses. `JUP/USD` and `PYTH/USD` push more slowly (~30–45 min on devnet) and remain wired-only for YES/NO settlement (`PYTH/USD` was exercised on devnet via void + LP return `6FobgN7B…`), while `SOL/USD`, `BTC/USD`, `ETH/USD`, and `XAU/USD` have all been settled end-to-end. The external pm-AMM `mUSDC` faucet enforces a 24h daily cap (`LIMITS.md` §4).
6. **Old composite wording score failed validation:** on held-out Polymarket markets, frozen v2 achieved `AUC 0.54` (95% CI `0.45`–`0.64`) and lost to a keyword check (`docs/validation.md`); Kalshi has no public dispute dataset and is marked not validated. The UI replaces the score with a factual **Resolution Profile**.
7. **Remaining manual checks:** `docs/user-check.md` holds `2` async external tester responses (from `3` verified external devnet wallet trades on `At9vQNAe…`, `docs/group-run.md`), with `0` full 15-minute think-aloud sessions on `/create` and `/check` yet; a real mobile-phone Solflare pass has not yet been recorded (desktop Solflare extension pass is verified on `D1s6Mbed…`).

---

## Try it in 60 seconds

1. **No wallet, no devnet SOL:** open <https://resolution-trust.vercel.app/> and press **Try without a wallet** to inspect the pre-settled real Solflare receipt ([`D1s6Mbed…` ↗](https://resolution-trust.vercel.app/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr)), the voided + LP-returned receipt ([`8nNKEcRu…` ↗](https://resolution-trust.vercel.app/receipt/8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ)), [keeper status ↗](https://resolution-trust.vercel.app/status), or the [103-variant bench ↗](https://resolution-trust.vercel.app/bench).
2. **With a devnet wallet:** connect Solflare (set to Devnet) or the throwaway browser wallet, grab devnet SOL via the retry airdrop / [faucet.solana.com ↗](https://faucet.solana.com/) and 1-click test `mUSDC`, pick a Pyth template on `/create`, preview the rules & SHA-256 hashes, publish, trade/sell/claim/redeem on `/market/<addr>`, and verify the receipt on `/receipt/<addr>`.

### Keyless verification commands (no wallet, no API keys)

**Supported runtime:** Node `>=20.20.0` (tested on Node `v20.20.2` and GitHub Actions Node `20`; `npm ci` runs with zero `EBADENGINE` warnings) and Rust/Cargo for `cargo test`.

```bash
npm ci
solana program show GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP --url devnet   # Authority: none (permanently frozen)
npm run bench                                                                   # 103 variants / 13 classes (local LiteSVM, offline)
npm run stats                                                                   # live devnet counters & freeze status
npm run verify -- D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr                  # re-hash rules & sources from devnet (real Solflare market)
npm run market -- resolve D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr          # recompute outcome from settling Pyth update (NO, MATCH)
npm run market -- resolve 8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ          # verify voided market with LP liquidity returned (VOID, MATCH)
npm run quote -- D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr                   # pm-AMM state alongside resolution status
npm run score -- POLY-3215008                                                   # live Jupiter Polymarket rules breakdown
npm run rescore -- docs/results/scores/*/*.json                                 # offline determinism check across published snapshots
npm run validate -- --baseline                                                  # offline negative validation of frozen v2 score
npm test                                                                        # 76 TypeScript tests + 13 Rust program tests
npm run typecheck                                                               # strict TypeScript check
npm run web:build                                                               # production Vite bundle
```

*Each command above was run from a fresh clone (`git clone` + `npm ci`) with `RT_WALLET=/nonexistent` on 7 Dec 2026 (`docs/verification-report.md` §1) and exited 0. Interactive and devnet write commands listed under **All commands** require a browser or a funded devnet wallet.*

- **Verified on chain (devnet receipts, external creators & external wallet trades):**
  - **External wallets traded on `At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo`:** `DKVE1481XxA9EariYj28FdyKCkTzEhHTu4DMY15DMX6d`, `6LeK4j8MsXqSn2fdKFXBrPia8BdSedU61t2RsYTxExsX`, `DCMcLBiyQLD44kWCTTwiaTbVQrRTkY1sJdUCGJB2xVTW` (txs in [docs/group-run.md](docs/group-run.md)).
  - **Externally created markets (`SOL/USD`, `20 mUSDC` LP each):** [`8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z`](https://resolution-trust.vercel.app/receipt/8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z) by `DKVE1481…` ([create tx](https://explorer.solana.com/tx/5NUarHE6cwEhkFojBhUVGxc316T639GPC9c1Tk9trnKkXrrdHSdWkiXNTGVRXFLHDWuh3mHNEgGuYvnt1WBS9B2M?cluster=devnet), [deposit tx](https://explorer.solana.com/tx/4TWi55aR9NoQR72X9Mq7bjtiMoGuMxLq73AnXGKe9RFatRbc9Uao9SwqeH5RxXsrh8XgerAnpag98dZ9kk6c9qxA?cluster=devnet), Railway keeper settled **NO**: [submit tx](https://explorer.solana.com/tx/3kKwRbdHEmUDJrgy84qzSW7fFZnufzZ5Y29Ei3SvP3v5fadR7EM6eXNTNc7VPVi41stTvqTgNeP2ghcEQ5naVF17?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/4GKTWaeCAaUq2yk5x8rNuwSuh4dRqUWyozm8neTwXRQ8pUTjmjSrn4qvyJXZmv6k85q2BJokv4RF5WeG56tU84b4?cluster=devnet), `MATCH` / `8/8` receipt API `verified: true`) and [`26HWu8aNkUKZD1b9y8syoSoiVzgQ936ANhAXNrweg3Z4`](https://resolution-trust.vercel.app/market/26HWu8aNkUKZD1b9y8syoSoiVzgQ936ANhAXNrweg3Z4) by `DCMcLBiy…` ([create tx](https://explorer.solana.com/tx/3nyMKznVd7Xt6z5fsa1c1Ce7krzxQdChgzV16NqwKvVuvEzMVG8wQLaGHfZ8vKwgTBFiTureeooSsgDsRf9JVLe7?cluster=devnet), [deposit tx](https://explorer.solana.com/tx/3s6Da6rRaVJnkYUVwdVDdaoR7AmTi1rvGpPh89Y5Xg42DJty4QVmKvLbJeDGV7GJyqYhhDPsNnt2aMMPMXnNEscX?cluster=devnet)); full details in [docs/group-run.md](docs/group-run.md).
  - **SOL/USD (real Solflare on Vercel → Railway keeper NO):** [`D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr`](https://resolution-trust.vercel.app/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr) ([create tx](https://explorer.solana.com/tx/3i2kNQawHfxsCu4YeZSrSNTGk1tssS4sYdg2d4Yv6TEjdXvH48ZWJobtBwDTq2sgfPrC72kbcSuj51btRjqEsRaB?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/2L1cFe1eU2PsaGXmtxMJbywRN3dvH2ahGGmyrz9V5tpKqWj6dxqsFp82E58SkxGSSRLSdjRBEWBPYskTiXXo8GPr?cluster=devnet))
  - **SOL/USD (full trade + sell + Railway keeper YES + claim winnings):** [`HQN61GvPuRmyKkFx7DoP1bwGQuSv3kqxBoUNupLuNyqx`](https://resolution-trust.vercel.app/receipt/HQN61GvPuRmyKkFx7DoP1bwGQuSv3kqxBoUNupLuNyqx) ([submit tx](https://explorer.solana.com/tx/2cwnTCDR2CK7Drp8FU1x1Y1ELA2bVYSZB2bUxJ9MMTubRV7NVu4N4EPq6wYHhP2bP5VTdrjgU62QA4ZH3KLaoed7?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/636y2fd4D57gHjbribvs2LmcbpP66kjx4gFM8ozh6jNKz4wU3aPTgMMPanCspX3yyquSGEgVxvHdhimT5Z1YqpEA?cluster=devnet), [claim tx](https://explorer.solana.com/tx/65i6RJGv9Jd9WgiTSbpYeG6i35fks3xAQWAkcMKu7uQFLoRJxMrT8R17LHfsNPqgzKhJU6GMQ5aRipnK7rZgsjf6?cluster=devnet))
  - **BTC/USD (Railway keeper NO):** [`GHzTxT5fqeb78Tsrq6zW5qMNSaYMtSHe9cBdD8QRfJZi`](https://resolution-trust.vercel.app/receipt/GHzTxT5fqeb78Tsrq6zW5qMNSaYMtSHe9cBdD8QRfJZi) ([create tx](https://explorer.solana.com/tx/5hedKekXTsvTM1KQQpgbBJxnWstn8hX4puUq8twYXbh6ZVbGTPxFhabRyuViqcginKy6s2yLuJg1RcWV59cMguRL?cluster=devnet), [submit tx](https://explorer.solana.com/tx/3AozocY72GBgVA1xMDGNiKY4cVSomKYnm1KqnoFkaQ9iQ9v97hPpDAEPkgPmk4x7atDRGrirUvaVAD8PS7X7rhCc?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/5xsbsRpknaWFTx5XWRe8vhsQ5SgaFbqvA3QWXyrEiKgnJcdJqM5Rb4A9eKSFJSLsXww8AizbWxvTL8zioEWgUx6Z?cluster=devnet))
  - **ETH/USD (Railway keeper YES):** [`HMHrgU2jRTDJUMN2ejUQMExNAHRV9pWPrQBCR7o6GcJx`](https://resolution-trust.vercel.app/receipt/HMHrgU2jRTDJUMN2ejUQMExNAHRV9pWPrQBCR7o6GcJx) ([create tx](https://explorer.solana.com/tx/cNT3r9XWz93Ftg4PaNkCPgkNPbHFS826scVN3kwugbfZNbn44p5qj9MHRTwLSfNyMHvB9v3KDY7tzTDddJ9kjFM?cluster=devnet), [submit tx](https://explorer.solana.com/tx/56tKe6cYMyVaG3KsGMUPTP9D8iMTC7aKsKYwZY9uymWUXtsTCEiHovtpWjqxDJrhoHTcMVjw4wVZ9vAVzM3Fi7Po?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/5DwBoTbbRwMatGaqd2TjfnfQhPKiovqQF1uuqh7N31aeoPG8GqSkX1drbqeeFuFhz8M8qsb4ixj1du8ksP8rPzp1?cluster=devnet))
  - **XAU/USD (Gold — Railway keeper YES):** [`BnKzrA4cAfFzYb1MfBz8pT3ABY9yoUWZZR5Yod3DHKz8`](https://resolution-trust.vercel.app/receipt/BnKzrA4cAfFzYb1MfBz8pT3ABY9yoUWZZR5Yod3DHKz8) ([create tx](https://explorer.solana.com/tx/4ngXab7KprY5CMx7nGW2SvAPutUxUMCQ156KByNZjHSTP1czqS3EoQbprAdqpX5SAA8fjquQnFR7QanvEa1o53GK?cluster=devnet), [submit tx](https://explorer.solana.com/tx/5T9weS1WTEx7LWbouPoTRyzZw4MVFcMk4V13DfTbPjX6XkDx8z51kgd67EL5eMDAQ2nxosbqEQSL1GLEs4ceikWJ?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/3WgwqbsuoLxRZzF1fcPYcXq1bTX1ZLk8S7kigzcudo2An5rkoDjqtqQxkWXnj8C45yHDGcoNaxDdxVr9RixeGNWs?cluster=devnet)). `XAU/USD` pushes every ~35–38 s while gold markets are open (`BnKzrA4c…` used a `300 s` window and settled `+17 s` after event time during open Tuesday gold hours) and pauses during commodity market weekend closures.
  - **Voided + LP liquidity returned (PYTH/USD Railway auto-void):** [`6FobgN7BurzKHbXt7rG7ypSsZ8Ai2TNsj68tioadXmj1`](https://resolution-trust.vercel.app/receipt/6FobgN7BurzKHbXt7rG7ypSsZ8Ai2TNsj68tioadXmj1) (`9.999999` of `10.000000` mUSDC returned — [void tx](https://explorer.solana.com/tx/3cB25WNGB7GDiGgin533rgHk3QqgWvGW7N1MVMExqRqM8pVyB1MdNQm9KgohscX6ZRhF42fE7fuEJRjhwe9pydgj?cluster=devnet), [claim tx](https://explorer.solana.com/tx/dPKZ4foJiDVUWXnwZpGFKicgFDSfN8AQj75dG14dVYN1ieQ8QfDWGTepaN99RU5ZZwP8zGW1aXKRyLJz3XDQLwF?cluster=devnet), [redeem tx](https://explorer.solana.com/tx/38YjvJHPLSP72GupN2tJMMiDHXJ6mc3YwKJeepqpP2jRfdUmisXzAuca4PbBzyLgczSjNTk7jbapQaoEjDBDhrbu?cluster=devnet)); earlier SOL/USD void receipt: [`8nNKEcRu…`](https://resolution-trust.vercel.app/receipt/8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ).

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

### Bench account & binary provenance (mainnet vs. devnet vs. synthetic)

| Component in `npm run bench` | Provenance | Details |
|---|---|---|
| **Cloned from Solana mainnet** | **None (`0` accounts, `0` binaries)** | Nothing in `bench/` is cloned from Solana mainnet. |
| `pm_amm.so` (`GV1FMGHR…`) | **Dumped from Solana devnet** | Third-party PREDICT pm-AMM binary dumped once from devnet on 5 Dec 2026 (`sha256 f8c52a12…`, verified before every run; `bench/fixtures/README.md`). |
| `mpl_token_metadata.so` (`metaqbxx…`) | **Dumped from Solana devnet** | Metaplex Token Metadata binary dumped once from devnet on 5 Dec 2026 (`sha256 bb0842f6…`) because `pm_amm::initialize_market` CPIs into it. |
| `resolution_trust.so` (`GVwDtXTz…`) | **Compiled from this repo** | Built from `programs/resolution_trust/` on 6 Dec 2026 (`sha256 b6baff34…`, matching the frozen devnet binary). |
| Pyth `PriceUpdateV2` accounts | **Synthetic (`LiteSVM setAccount`)** | Account owner set to Pyth receiver (`rec5EKMG…`) by fiat with test feed ID, price, confidence, exponent, publish time, and verification byte. Pyth/Wormhole signature verification is **not** tested by the bench. |
| Collateral mint, wallets, ATAs, VM clock | **Synthetic (`LiteSVM setAccount`)** | 6-decimal mock mint, funded keypairs, and simulated clock timestamps (`bench/vm.ts`). |
| Impossible corrupted states (`O01`–`O05`, `V09`) | **Synthetic (`LiteSVM setAccount`)** | `Record` or pm-AMM `Market` bytes overwritten after settlement/void to confirm off-chain recomputation flags mismatches the program cannot emit. |

**The 4 misses (named upfront):**
1. **`G05` — Legacy: choose which update settles (first submitted wins):** applies only to the 7 pre-M2 legacy markets; attacker settles from a later in-window price while the earliest price said YES.
2. **`N01` — Suppress the earliest update (no watcher):** without any honest watcher posting `t1`, the attacker posts only `t2` and flips the outcome; post-settlement checks still say `match=true` because the chain never saw `t1`.
3. **`N04` — Correction arrives after finalize:** if the attacker finalizes before the honest watcher posts `t1`, `t1` is refused (`AlreadyResolved`) and the outcome stays NO.
4. **`N06` — Nobody submits any in-window update:** without a watcher, `finalize` fails (`NoEvidence`) and the market never reaches YES/NO (mitigated for LPs by `void_market` + matched-pair liquidity return in `V01`, while single-side trader tokens in third-party pm-AMM still require pairing to redeem).

**The 3 watcher-dependent cases (named upfront):**
1. **`N02` — Same sequence WITH an honest watcher:** watcher posts `t1` first; attacker's `t2` is refused (`NotEarlier`) and market settles YES.
2. **`N03` — Honest late correction:** attacker posts `t2` first; watcher posts earlier `t1` before finalization and replaces `t2` by design; settles YES.
3. **`N05` — Watcher beats the finalize delay at the last second:** finalize at `+59s` is refused (`TooEarlyToFinalize`), watcher posts `t1` at `+59s`, and market settles YES at `+60s`.

**Live devnet counters (`npm run stats`, snapshot on 8 Dec 2026):** `33` markets created (`26` earliest-wins, `7` legacy), `24` settled (`16` by dedicated keeper wallets — including remote Railway keeper `HN94h9hW…` across `SOL/USD`, `BTC/USD`, `ETH/USD`, and `XAU/USD` — and `8` by builder wallet), `6` voided, `3` open, `0` awaiting void, **`0` mismatches**, **`0` receipt failures** across all `30` terminal markets, and **`program upgrade authority frozen`**.

**Honest negative result (the old composite score, `npm run validate -- --baseline`):** on held-out past Polymarket markets, frozen v2 flags `53%` of disputed markets (95% CI 39%–68%) and `41%` of clean ones (33%–48%), precision `1.0%` vs `0.78%` base rate, AUC `0.54` (0.45–0.64), and loses to a keyword check (`docs/validation.md`). In the UI, the composite score is **replaced by a Resolution Profile of verifiable facts**; the old score remains only inside a clearly labelled **Wording panel** on `/check` with the validation warning, and **Kalshi is marked not validated**.

---

## Why Solana

Self-settling prediction markets with cryptographic receipts require three primitives in one atomic transaction: cheap account creation so every market can store its `Record`, `Evidence`, and pm-AMM accounts on-chain before the event; synchronous CPI composition so a frozen PDA (`6gHUw4Sh…`) owns the pm-AMM market authority and executes settlement or accrual without human signers; and on-chain Pyth `PriceUpdateV2` push accounts readable directly inside the settlement instruction with zero API keys or off-chain relays. Solana's upgradeable loader also lets us permanently revoke upgrade authority (`Authority: none`, [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet)), turning "no one can edit committed rules" into an on-chain fact anyone can verify with `solana program show`.

## Best use of pm-AMM

Resolution Receipts uses **PREDICT pm-AMM** (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`) across the entire market lifecycle — from PDA-owned initialization and time-decayed reserve quoting through settlement, winning claims, and voided LP liquidity recovery — while removing creator/admin override risk by locking pm-AMM resolution authority strictly to our frozen program PDA (`6gHUw4ShktfWy6hwA2NC5G2YbnLkrei9B44iRtgoxmxe`, `Authority: none`). Full transaction log and verification outputs live in [docs/verification-report.md](docs/verification-report.md).

### Instructions used & observed Solana devnet transactions

| pm-AMM instruction | How Resolution Receipts uses it | Observed devnet transaction(s) |
|---|---|---|
| `initialize_market` | Invoked via PDA-signed CPI inside `create_market` after validating rules/sources SHA-256 hashes, strike, window, and future `end_ts`; binds market authority to our PDA | Real Solflare `D1s6Mbed…` [create tx](https://explorer.solana.com/tx/3i2kNQawHfxsCu4YeZSrSNTGk1tssS4sYdg2d4Yv6TEjdXvH48ZWJobtBwDTq2sgfPrC72kbcSuj51btRjqEsRaB?cluster=devnet) · full-flow `HQN61GvP…` [create tx](https://explorer.solana.com/tx/3MGLtbUoU8ZN8Wsu6Q7szuyV2BMewzmtXo1Q6rsvnZbqfhzMjsoFKV6okDveFX2JroVkuxzhKo6dzVfJbd4TXsu6?cluster=devnet) |
| `deposit_liquidity` | Creator seeds initial `mUSDC` pool liquidity at 50/50 immediately after commitment | `D1s6Mbed…` [deposit tx](https://explorer.solana.com/tx/25JFmypuPPaunELYS5DCqcukefThzkuYNKSCc5xVcjPCTx6GoW5CVFUk5guKFFypt1EgKcTiozGJgttTfvpctcZH?cluster=devnet) · `HQN61GvP…` [deposit tx](https://explorer.solana.com/tx/EWjAYpoC8LJLozYeCQmoGA5LgiatXBQB5s946vYPF8Jd6fwEPQTHMUxboMkHbrrMR2N4DWEEseBBrjtADdZDZRq?cluster=devnet) |
| `swap` (`usdcToYes` / `usdcToNo`) | Buy YES or NO priced against live accrued reserves (`accruedReserves`, scaling reserves by $\sqrt{(T-t)/(T-t_0)}$ to avoid `SlippageExceeded 6007`) + plain-language ticket sentence (`src/ticket.ts`) | `HQN61GvP…` [buy YES](https://explorer.solana.com/tx/5YuWraEdgevwKX8B48hY68ogwQSmZ9fziux9eHprRCnbom2QdxeWr9wo2wrufGqomhjSWKHCFD1i9VVoBLsKAUfK?cluster=devnet) (`3 mUSDC → 5.385606 YES`), [buy NO](https://explorer.solana.com/tx/5QEBzCLLM3zqPBgwoUk59ZAN5fRP27EuDRW4XyT9VyrZJpuDKyFtbSxdVWdJF1hoFNszdsWQdhpjxsvfHkyBLgAm?cluster=devnet) (`2.5 mUSDC → 5.391246 NO`) · `At9vQNAe…` [buy YES](https://explorer.solana.com/tx/5RVrXtjMGaCG2Zy6WTZyydc9teVmxgzmFZziP6V84xjAEq5DetmrjQc8msmiXvHZJ1bFxF8kbnRi8bEnVi63TJJu?cluster=devnet) |
| `swap` (`yesToUsdc` / `noToUsdc`) | Sell YES or NO shares before expiry via closed-form `estimateSellOutput` (net of 2% fee, verified against `pm_amm.so`) | `HQN61GvP…` [sell YES tx](https://explorer.solana.com/tx/e6mxT5CF6WVDZNpE1Cg9DQgK7Y4oeJ1qsoSdhhJYULaE7hyp7u1nr6ph5wTk5VfoqE4MoPzjPK8xsV9DnS5VAnP?cluster=devnet) (`1.000000 YES → 0.480822 mUSDC` vs `0.4809` quote) |
| `resolve_market` | Invoked via PDA-signed CPI inside `finalize` using the earliest in-window Pyth update; direct creator calls fail with `Unauthorized (6008)` | `HQN61GvP…` [finalize YES](https://explorer.solana.com/tx/636y2fd4D57gHjbribvs2LmcbpP66kjx4gFM8ozh6jNKz4wU3aPTgMMPanCspX3yyquSGEgVxvHdhimT5Z1YqpEA?cluster=devnet) · `D1s6Mbed…` [finalize NO](https://explorer.solana.com/tx/2L1cFe1eU2PsaGXmtxMJbywRN3dvH2ahGGmyrz9V5tpKqWj6dxqsFp82E58SkxGSSRLSdjRBEWBPYskTiXXo8GPr?cluster=devnet) · creator override refused [tx](https://explorer.solana.com/tx/7tGGjAriKiFDJSkexXcVdnsu2oFTupyqtESJ7pzKR6gkxwXdZfxBau1RGDXu9EJwbgtbsutZjWneFk9et2hHffw?cluster=devnet) |
| `claim_winnings` | Burns YES + NO atomically post-settlement and pays `1 mUSDC` per winning share (claiming with only losing shares burns them for `0 mUSDC`; pre-settle, swapped-mint, and double claims all fail on-chain) | `HQN61GvP…` [claim tx](https://explorer.solana.com/tx/65i6RJGv9Jd9WgiTSbpYeG6i35fks3xAQWAkcMKu7uQFLoRJxMrT8R17LHfsNPqgzKhJU6GMQ5aRipnK7rZgsjf6?cluster=devnet) (`+4.385606 mUSDC` exact 1:1 payout); pre-settle [`4zNqhvDh…`](https://explorer.solana.com/tx/4zNqhvDhjf34Pv1U1kdBpyuE5p2gQwaGBxmxvhC9P6PtYJyD3VDagze7qDsghFqxzhsRSSgkH3a4yDEn6kvQxQV8?cluster=devnet), swapped-mint [`52db4FNa…`](https://explorer.solana.com/tx/52db4FNaC6wJg7pbQjYUut6GWcMyioM5CoWao5Pa6EsmEQvfKmCDps9hZNBbSR9ofhCNvP6y9ige4B5iKJTvfPhV?cluster=devnet), double-claim [`3HGTas5Z…`](https://explorer.solana.com/tx/3HGTas5ZTd5dxyDKERmpVekrDDUWSJt85Hi8gc9YiDho7q3ws2nphWQ1fxxnEVmwgRcRhNNMx8A1unZVS8eV5jV9?cluster=devnet) |
| `accrue`, `claim_lp_residuals`, `redeem_pair` | On timed-out markets with no valid Pyth update, `void_market` seals `outcome = VOID` and CPIs into `pm_amm::accrue` so LPs withdraw residuals and burn matched YES+NO pairs for `mUSDC` | `6FobgN7B…` (`9.999999 / 10.000000 mUSDC` returned): [void+accrue](https://explorer.solana.com/tx/3cB25WNGB7GDiGgin533rgHk3QqgWvGW7N1MVMExqRqM8pVyB1MdNQm9KgohscX6ZRhF42fE7fuEJRjhwe9pydgj?cluster=devnet), [claim](https://explorer.solana.com/tx/dPKZ4foJiDVUWXnwZpGFKicgFDSfN8AQj75dG14dVYN1ieQ8QfDWGTepaN99RU5ZZwP8zGW1aXKRyLJz3XDQLwF?cluster=devnet), [redeem](https://explorer.solana.com/tx/38YjvJHPLSP72GupN2tJMMiDHXJ6mc3YwKJeepqpP2jRfdUmisXzAuca4PbBzyLgczSjNTk7jbapQaoEjDBDhrbu?cluster=devnet) · `8nNKEcRu…` (`9.999999 / 10` mUSDC) |

### Observed pm-AMM price movement & void recovery

- **Live implied-probability movement (devnet):** `At9vQNAe…` opened at `50.0%`, reached `55.2%` across 3 builder swaps, and now trades at `50.19%` YES (`49.81%` NO) across 7 on-chain swaps — 3 builder swaps, 1 team Solflare swap, and 3 external wallets trading both YES and NO ([docs/group-run.md](docs/group-run.md), verified via `npm run quote -- At9vQNAe…`); `6VTtK86W…` moved `50.0% → 54.4%` across 4 builder swaps; `HQN61GvP…` moved `50.0% → 48.2%` across buy YES, buy NO, and sell YES; `npm run e2e` verified live browser swap movement `50.0% → 55.9%` on `/market/<addr>` (and all live YES prices surface on `/` and `/markets` directly from decoded `pm_amm` reserves via `pmYesPrice`).
- **Void & LP return path (with honest limit):** When no valid Pyth update lands before `end_ts + window_secs`, `void_market` invokes `pm_amm::accrue` after the 60 s grace period and locks `record.outcome = VOID`. LPs recover ~100% of matched liquidity (`9.999999 / 10.000000 mUSDC`, `0.000001` fixed-point rounding dust, proven on `8nNKEcRu…`, `6FobgN7B…`, and bench `V01`). Because third-party `pm_amm` exposes `redeem_pair` (1 YES + 1 NO → 1 mUSDC) and no unilateral single-side refund, unbalanced single-side YES or NO holders on a voided market may be unable to recover their funds — surfaced at the top of this README and before the first buy on `/market/<addr>`. See [docs/verification-report.md](docs/verification-report.md) for all logs and Explorer links.

## Docs & decisions log

- **[JUDGES.md](JUDGES.md)** — claim-by-claim commands, expected outputs, evidence links, and status (including Claim 16 CI green and Claim 17 no-admin-override / frozen authority).
- **[LIMITS.md](LIMITS.md)** — full limits of live data, devnet, test collateral, keeper uptime, single-side pm-AMM void limits, and unbuilt features.
- **[docs/bench.md](docs/bench.md)** — category definitions (`REFUSED`, `FLAGGED`, `HANDLED`, `NEEDS_WATCHER`, `MISSED`), 13 distinct classes / 103 variants in local LiteSVM, "Bad news first", and bench limits.
- **[docs/decisions.md](docs/decisions.md)** — dated incident & architecture log (Pyth update selection & Hermes 401, earliest-wins & demonstrated attack, duplicate-data bug, failed composite score, receipt reframing, void/timeout path).
- **[docs/integrate.md](docs/integrate.md)** — how another app creates a market, fetches `GET /api/receipt/<market>`, or recomputes receipts independently with zero trust (with tested TypeScript snippets).
- **[docs/verification-report.md](docs/verification-report.md)** — fresh-clone suite, live devnet lifecycle (trade, sell, claim, void, manual claim attacks), and live Vercel Playwright audit.
- **[docs/sources.md](docs/sources.md)** — verified external URLs, protocol specs, APIs, and licenses cited in this README.
- **[docs/reuse-audit.md](docs/reuse-audit.md)** — code origin, declared author reuse, and third-party dependency audit.
- **[docs/design-system.md](docs/design-system.md)** — Archival Folio UI token system, loading states, animations, and responsive components ([docs/design-research.md](docs/design-research.md), `docs/evidence/ui/`).
- **[docs/validation.md](docs/validation.md)** — pre-registered M3 validation of frozen v2, misses one by one, and baseline comparison.
- **[docs/keeper.md](docs/keeper.md)** — how the permissionless keeper works (dedicated RPC, failover, auto-void) and what it does not promise.
- **[docs/demo-script.md](docs/demo-script.md)** — 2–3 minute video demo script (scene + ticket sentence in first 20 s, 60 s flow, receipt recompute, bench misses, limits).
- **[docs/group-run.md](docs/group-run.md)** — verified external wallet devnet trade log (`3` external wallets verified on `At9vQNAe…`), invite ([docs/group-run-invite.md](docs/group-run-invite.md)), and group-run protocol.
- **[docs/user-check.md](docs/user-check.md)** — protocol and log for real external feedback (`2` async external tester responses recorded from `At9vQNAe…`; `0` full think-aloud sessions yet).

## All commands

Keyless / offline commands (all verified in the fresh-clone run above):
```bash
npm run bench                                      # offline local LiteSVM attack bench (13 classes / 103 variants)
npm run stats [-- --json]                          # live devnet counters & program freeze status
npm run verify -- <MARKET_ID>                      # re-hash rules/sources and verify anchored scores
npm run market -- resolve <PM_AMM_MARKET>          # read-only on settled/voided market (recompute outcome vs rule)
npm run quote  -- <PM_AMM_MARKET>                  # pm-AMM price alongside score/status
npm run score  -- POLY-3215008                     # live Jupiter Polymarket wording/venue breakdown
npm run rescore -- docs/results/scores/*/*.json    # offline determinism check across published snapshots
npm run validate [-- --baseline]                   # offline validation of frozen v2 on held-out set
npm test                                           # 76 TS tests + 13 Rust program tests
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

## Deployed (Solana devnet)

| Component | Address |
|---|---|
| Resolution Trust program | `GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP` (upgraded 6 Dec 2026 with `void_market`, tx `5HSkSzae…`; **upgrade authority permanently frozen**, `Authority: none`, [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet)) |
| PREDICT pm-AMM program | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| Pyth push accounts (devnet) | **Settled end-to-end:** `SOL/USD` `7UVimffx…`, `BTC/USD` `4cSM2e6r…`, `ETH/USD` `42amVS4K…`, `XAU/USD` `2uPQGpm8…` · **Wired:** `JUP/USD` `7dbob1ps…`, `PYTH/USD` `8vjchtMu…` (`PYTH/USD` void + LP return verified; `src/constants.ts`) |
| Railway always-on keeper wallet (public key only) | `HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6` (`config/keepers.json`; secret stored only in Railway `RT_KEEPER_KEY_JSON`) |
| Earlier local dev keeper wallet (public key only) | `BhEhgQG5uwFwF4dv8ApSYcFo8LpAFFYqCdzneW7te1iu` (`config/keepers.json`) |

## What is new vs. open-source reuse

All program, bench, keeper and UI code in this repo was written during the hackathon. No third-party project code was copied. Third-party libraries, fonts, binaries and datasets are listed below (see [docs/reuse-audit.md](docs/reuse-audit.md)).

- **Reused from the author's own `closed-door` project** (`Emmanuel Olagbemisoye`, personal hackathon repo, `private: true`): two CSS primitives in `web/src/style.css` — the double-bordered rubber-stamp treatment (`.stamp`, radial ink mask, `rt-thump` spring keyframe) and the horizontal `clip-path` `rt-line-in` reveal keyframe used for rule-hash wipes and staggered receipt checks.
- **Typography (SIL Open Font License 1.1):** `Newsreader` (Production Type), `DM Sans` (Colophon Foundry), and `IBM Plex Mono` (IBM), loaded from Google Fonts in `web/index.html`.
- **Icons (MIT License):** [Tabler Icons](https://tabler.io/icons) rendered as inline SVGs in `web/src/ui.ts` (zero runtime icon package).
- **PREDICT pm-AMM & `@pm-amm/sdk`** (MIT, <https://github.com/sparkfun-labs/pm-amm>): on-chain AMM program invoked via CPI, SDK for quotes/swaps/liquidity withdrawal, and `bench/fixtures/pm_amm.so` (dumped once from devnet so `npm run bench` runs offline; see `bench/fixtures/README.md`).
- **Metaplex Token Metadata** (`bench/fixtures/mpl_token_metadata.so`, open source): dumped once from devnet because pm-AMM's `initialize_market` CPIs into it during offline bench runs.
- **Pyth Network** (`PriceUpdateV2` receiver account layout): decoded directly in Rust and TypeScript; no Pyth vendor SDK copied.
- **LiteSVM** (`litesvm`, MIT/Apache-2.0): local Solana VM used by `npm run bench`.
- **Wallet Standard** (`@wallet-standard/app`, `@wallet-standard/features`, `@solana/wallet-standard-features`): standard browser wallet discovery/signing interface used to connect Solflare without bundling a vendor adapter.
- **Standard dependencies:** `@anchor-lang/core`, `@solana/web3.js`, `@solana/spl-token`, `@noble/hashes`, `buffer`, `vite`, `tsx`, `typescript`, `playwright-core`.
- **Third-party market data snapshots (`data/`):** collected on 5 Dec 2026 from Jupiter Prediction's public API, Polymarket's Gamma API, and Kalshi's public API so `npm run validate` and `npm test` run offline.
