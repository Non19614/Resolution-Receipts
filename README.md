# Resolution Receipts

**A prediction market that settles itself by a rule committed before the event, plus a receipt anyone can recompute.**

[Live demo ↗](https://resolution-trust.vercel.app/) · [Keeper status ↗](https://resolution-trust.vercel.app/status) · [Attack bench](docs/bench.md) · [Decisions log](docs/decisions.md) · _Demo video: not yet recorded_

Solana devnet · pm-AMM · Pyth (SOL, BTC, ETH, XAU, JUP, PYTH) · Upgrade authority frozen (`Authority: none`)

---

## Who decided?

Five friends bet on a simple question: will SOL close above $55 at 5pm on Friday? The money goes into a pool. At 5:01, two people post two screenshots from two exchanges: 54.98 and 55.02. Someone says the person holding the pool is biased. Nobody can prove which price counts, because nobody agreed beforehand on the price source, the exact minute, or who gets to call it.

*Illustrative scenario, not a real event.*

The question was never hard. What was missing was agreeing, before the bet, on how it would be decided.

## What this does

Create a market from a template: asset, threshold, time. Resolution Receipts commits the rule and its price source on Solana before the event. A verified Pyth update inside the window decides the outcome. The earliest one wins, and anyone can submit it. After settlement, anyone can recompute the receipt from the committed rule and the on-chain price, without trusting us.

If a market can't settle, anyone can void it after a 60 s grace period and matched liquidity goes back to the LPs.

> **Warning on voided markets:** If a market cannot settle and is voided, **only LP liquidity (matched YES+NO pairs) is returned**. **Single-side YES or NO holders may be unable to recover their funds**, because the third-party PREDICT `pm_amm` program has no single-side void refund instruction (only `redeem_pair` for 1 YES + 1 NO → 1 USDC).

## Try it in 60 seconds

1. Open the [live app ↗](https://resolution-trust.vercel.app/), connect Solflare on devnet (or use the throwaway devnet wallet + automatic retry airdrop / [faucet.solana.com ↗](https://faucet.solana.com/) + 1-click test mUSDC faucet), pick a Pyth asset template, and publish.
2. Share the link (Open Graph link previews show the question and live state) and trade YES or NO, sell before expiry, claim winnings after settlement, or redeem YES+NO pairs, priced by pm-AMM.
3. Watch it settle via the always-on Railway keeper ([live heartbeat ↗](https://resolution-trust.vercel.app/status)), then open the receipt and check every recomputed line.

**No-funds judge path (zero wallet, zero SOL):** open the pre-settled real Solflare receipt ([`D1s6Mbed…` ↗](https://resolution-trust.vercel.app/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr)), the voided + LP-returned receipt ([`8nNKEcRu…` ↗](https://resolution-trust.vercel.app/receipt/8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ)), the [103-variant bench ↗](https://resolution-trust.vercel.app/bench), [keeper status ↗](https://resolution-trust.vercel.app/status), or run the keyless CLI commands below (recorded runs in `docs/results/`).

Or verify any receipt from the command line (**no wallet, no API keys**):

```bash
npm install
npm run bench                                                          # 103 scripted variants across 13 attack classes (local LiteSVM, offline)
npm run stats                                                          # live devnet counters: created, settled by keeper, voided, mismatches
npm run verify -- D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr         # re-hash committed rules & sources from devnet (real Solflare market)
npm run market -- resolve D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr # recompute outcome from the settling Pyth update (NO, MATCH)
npm run market -- resolve 8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ # verify a voided devnet market where LP liquidity was returned (VOID, MATCH)
npm run validate -- --baseline                                         # reproduce the negative validation of the old risk score (offline)
npm run web:dev                                                        # open the web app locally
```

- **Real Solflare + Railway keeper devnet receipts (4 consecutive remote settlements):**
  - [`D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr`](https://resolution-trust.vercel.app/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr) (created via real Solflare on Vercel — [create tx](https://explorer.solana.com/tx/3i2kNQawHfxsCu4YeZSrSNTGk1tssS4sYdg2d4Yv6TEjdXvH48ZWJobtBwDTq2sgfPrC72kbcSuj51btRjqEsRaB?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/2L1cFe1eU2PsaGXmtxMJbywRN3dvH2ahGGmyrz9V5tpKqWj6dxqsFp82E58SkxGSSRLSdjRBEWBPYskTiXXo8GPr?cluster=devnet))
  - [`ffSqUuffxkFXc6Nwq92CkevMJynoXTXPsPdm27XML5h`](https://resolution-trust.vercel.app/receipt/ffSqUuffxkFXc6Nwq92CkevMJynoXTXPsPdm27XML5h) ([submit tx](https://explorer.solana.com/tx/pCrQVksQrKJADposu9zoRWpKwcPCPJdAweepXM4CeHnAhicbWRDtd8JW5dsB9Js6Zdh5LmcZU3AoTAs8hJanW8g?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/4iT9b8pDGaUiwuFQUpZ49Lu7VcBXxeAVG4X7U21DwoZqJmvratHsBnDeMKZshhouNHHqLsZzN28aK4rv61GoSt1z?cluster=devnet))
  - [`EB4mRyUTM5tM2LhiFvZJtNjBMxYPg8dPDZVfWPMWhz6D`](https://resolution-trust.vercel.app/receipt/EB4mRyUTM5tM2LhiFvZJtNjBMxYPg8dPDZVfWPMWhz6D) ([submit tx](https://explorer.solana.com/tx/2SARcx6gG8sMLqrHtXpbxVsQGiSQD9mbUCvfuWLp4DWwWgKVKFECcgX2SdkQomH15keVUWhczNVPx2Ljgsyg1SmN?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/61U9XtYeXib3h4yDXQ8Y5q9Jjmqa98UHLQ9ELz15HZBYhJvd7VFRDWaCQ98U53hnGRtZ7H9gjFdRk7UUfuXgr6Vd?cluster=devnet))
  - [`9X3A839k3ftae5PEhZD35kVsDxkv6HngDRBFC5aJWhHj`](https://resolution-trust.vercel.app/receipt/9X3A839k3ftae5PEhZD35kVsDxkv6HngDRBFC5aJWhHj) ([submit tx](https://explorer.solana.com/tx/3DiwEy9GNE6SFgPzokmBPWkZVvBsTpLk3pXeFekGuihrLmMuDbTU1E6dQqh8ej4oSELddwEqEXjte9FZnRPuLd3D?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/2pfkHLdDZVUztQQicbCG8dc9Xs9reqJ6cRBprTejhDratPEKrXCMjJtvoiu34Sb2NkBUx8jV8P8zGnPCRZMPALK8?cluster=devnet))
- **Voided + LP liquidity returned devnet receipt:** [`8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ`](https://resolution-trust.vercel.app/receipt/8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ) (`9.999999` of `10.000000` mUSDC returned — [void tx](https://explorer.solana.com/tx/3rpG2utAa6PfevFYN2Tcf3sD88w9hoMV36uwrthF47Bwpou8nPsDqZY4Sq9waAoqyDUiYkhfPk5tc36EYFhoLcB8?cluster=devnet), [claim tx](https://explorer.solana.com/tx/2bowPwpibZkQobm8Gw3XDcJ7ZRAL6okhoRuqZjmz3MKFktvoLuLVskZ1dhm9vek7aRXoiX4ihYpTekatuvu1C8jQ?cluster=devnet), [redeem tx](https://explorer.solana.com/tx/66nxESHGXT3CJ7dz4iYeyBGLfLwFvxy277AcX832CyBhpN7tUAWnTDM5DV9vTtekRpAbYmwc3kHJNPi4xrw2yKQ1?cluster=devnet)).

## One measured number (local LiteSVM)

**103 scripted attack variants across 13 distinct attack classes**, run against the real compiled binaries (`resolution_trust.so`, `pm_amm.so`, `mpl_token_metadata.so`) in **local LiteSVM** with no keys (`npm run bench`): **68 refused, 10 flagged, 18 handled, 3 need a watcher, 4 missed**. The 4 misses and 3 watcher cases are listed first ([docs/bench.md](docs/bench.md), [docs/results/bench.json](docs/results/bench.json)):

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

**Live devnet counters (`npm run stats`, snapshot on 6 Dec 2026):** `19` markets created (`12` earliest-wins, `7` legacy), `13` settled (`5` by dedicated keeper wallets — including `4` consecutive remote settlements by the always-on Railway keeper `HN94h9hW…`, one of which was created live via real Solflare on Vercel — and `8` by builder wallet), `4` voided, `2` open, `0` stuck/awaiting void, **`0` mismatches** across all `17` terminal markets.

**Honest negative result (the old composite score, `npm run validate -- --baseline`):** on held-out past Polymarket markets, frozen v2 flags `53%` of disputed markets (95% CI 39%–68%) and `41%` of clean ones (33%–48%), precision `1.0%` vs `0.78%` base rate, AUC `0.54` (0.45–0.64), and loses to a keyword check (`docs/validation.md`). In the UI, the composite score is **replaced by a Resolution Profile of verifiable facts**; the old score remains only inside a clearly labelled **Wording panel** on `/check` with the validation warning, and **Kalshi is marked not validated**.

## Why Solana

Self-settling prediction markets with cryptographic receipts require three primitives in one atomic transaction: cheap account creation so every market can store its `Record`, `Evidence`, and pm-AMM accounts on-chain before the event; synchronous CPI composition so a frozen PDA (`6gHUw4Sh…`) owns the pm-AMM market authority and executes settlement or accrual without human signers; and on-chain Pyth `PriceUpdateV2` push accounts readable directly inside the settlement instruction with zero API keys or off-chain relays. Solana's upgradeable loader also lets us permanently revoke upgrade authority (`Authority: none`, [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet)), turning "no one can edit committed rules" into an on-chain fact anyone can verify with `solana program show`.

## How we use pm-AMM

Resolution Receipts uses the **PREDICT pm-AMM** (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`) as its full pricing and liquidity engine, while locking resolution authority strictly to our frozen program PDA (`6gHUw4ShktfWy6hwA2NC5G2YbnLkrei9B44iRtgoxmxe`):

| pm-AMM instruction | How Resolution Receipts uses it | Observed devnet transaction / status |
|---|---|---|
| `initialize_market` | Invoked via PDA-signed CPI inside `create_market` after validating rules/sources hashes, strike, window, and future `end_ts` | Observed on-chain — e.g. real Solflare market `D1s6Mbed…` [create tx](https://explorer.solana.com/tx/3i2kNQawHfxsCu4YeZSrSNTGk1tssS4sYdg2d4Yv6TEjdXvH48ZWJobtBwDTq2sgfPrC72kbcSuj51btRjqEsRaB?cluster=devnet) |
| `deposit_liquidity` | Creator seeds initial test mUSDC liquidity immediately after market creation | Observed on-chain — e.g. `D1s6Mbed…` [deposit tx](https://explorer.solana.com/tx/25JFmypuPPaunELYS5DCqcukefThzkuYNKSCc5xVcjPCTx6GoW5CVFUk5guKFFypt1EgKcTiozGJgttTfvpctcZH?cluster=devnet) |
| `swap` (`usdcToYes` / `usdcToNo`) | Buy YES or NO with accrued-reserve quotes (`accruedReserves`, 3% max slippage) in CLI and `/market/<addr>` | Observed on-chain — e.g. `At9vQNAe…` [YES buy](https://explorer.solana.com/tx/5RVrXtjMGaCG2Zy6WTZyydc9teVmxgzmFZziP6V84xjAEq5DetmrjQc8msmiXvHZJ1bFxF8kbnRi8bEnVi63TJJu?cluster=devnet), [NO buy](https://explorer.solana.com/tx/483fgBado6kLzMexCpWJmpthsqjzm2wdLkSoeQxo3ZDTmXWrzTupWWtGPamgxVMU9BkVQuz5jgaUVQfekE5dyY7K?cluster=devnet), [YES buy #2](https://explorer.solana.com/tx/3ZwHBtHxFyxBTKQSCrjQeJqPCwT6pfeTvRGForvNTzMQ6hmXmLnrLpuBwPbVTViKky1Mh34EtinHWdJuTMR5zDF9?cluster=devnet) |
| `swap` (`yesToUsdc` / `noToUsdc`) & `claim_winnings` | Sell shares before expiry (`estimateSellOutput`, exact to the micro-USDC against `pm_amm.so` in local LiteSVM) and claim 1 mUSDC per winning share after settlement on `/market/<addr>` | Built in UI (`web/src/pages/market.ts`); sell quote verified in local LiteSVM; standalone devnet tx not yet recorded |
| `resolve_market` | Invoked via PDA-signed CPI inside `finalize` using the earliest in-window Pyth update; direct creator calls fail with `Unauthorized (6008)` | Observed on-chain — e.g. Railway keeper on `D1s6Mbed…` [finalize tx](https://explorer.solana.com/tx/2L1cFe1eU2PsaGXmtxMJbywRN3dvH2ahGGmyrz9V5tpKqWj6dxqsFp82E58SkxGSSRLSdjRBEWBPYskTiXXo8GPr?cluster=devnet); creator override refused [tx](https://explorer.solana.com/tx/22t8e9cxidLcj5gYTK31GykaiWabZzKRWNwPmaWqYYceCeFUccFozqANVPhM3utLrFkY8mY6edm5QAUYTa5rrsC8?cluster=devnet) |
| `accrue`, `claim_lp_residuals`, `redeem_pair` | `void_market` CPIs into `accrue` on timed-out markets; LPs reclaim matched YES+NO pairs as mUSDC (`redeem_pair` is also exposed anytime in `/market/<addr>`) | Observed on-chain — `8nNKEcRu…` returned `9.999999` of `10` mUSDC: [void+accrue](https://explorer.solana.com/tx/3rpG2utAa6PfevFYN2Tcf3sD88w9hoMV36uwrthF47Bwpou8nPsDqZY4Sq9waAoqyDUiYkhfPk5tc36EYFhoLcB8?cluster=devnet), [claim](https://explorer.solana.com/tx/2bowPwpibZkQobm8Gw3XDcJ7ZRAL6okhoRuqZjmz3MKFktvoLuLVskZ1dhm9vek7aRXoiX4ihYpTekatuvu1C8jQ?cluster=devnet), [redeem](https://explorer.solana.com/tx/66nxESHGXT3CJ7dz4iYeyBGLfLwFvxy277AcX832CyBhpN7tUAWnTDM5DV9vTtekRpAbYmwc3kHJNPi4xrw2yKQ1?cluster=devnet) |

## One memorable action: create, share, trade, settle (or void), recompute

1. **Create from a template (`/create`):** pick asset (`SOL/USD`, `BTC/USD`, `ETH/USD`, `XAU/USD`, `JUP/USD`, or `PYTH/USD`), threshold (preset or custom), and UTC date (default settlement window **300 s** for fast feeds, **3600 s** for slower devnet feeds). Before signing anything, the app previews the exact rules text, `rules_hash`, and `sources_hash`. **Solflare** signs in the browser via the Wallet Standard (with a labelled throwaway devnet wallet option for testing without an extension).
2. **Share & trade (`/market/<address>`):** every created market has a shareable URL, live **PREDICT pm-AMM** pricing, Buy YES / Buy NO swaps, a Resolution Profile of facts, an "Act as a watcher now" fallback, and a "Void market & return LP liquidity" control if a window ever expires with no update.
3. **Settle or void (`npm run keeper`):** a permissionless keeper watches devnet markets using a dedicated RPC (`RT_RPC_URL`) with fallback failover (`RT_RPC_FALLBACK`), submits the earliest valid in-window Pyth update, finalizes after 60 s, and calls `void_market` if a window closes with no update. No person — not even the creator — holds pm-AMM resolution authority.
4. **Recompute (`/receipt/<address>` or CLI):** anyone opens the receipt page (or runs `npm run verify` + `npm run market -- resolve`) to re-derive the committed rules/sources hashes from on-chain parameters, check PDA authority, verify the Pyth update was in-window and earliest recorded (or verify `VOID` + unresolved pm-AMM), and recompute the outcome.

## What this does that hourly price markets do not

An hourly price market is judged by its prices and its liquidity. A resolution receipt is judged by whether its settlement can be checked afterwards. Every market created here locks its rules text and source specification as SHA-256 hashes on-chain before the event, hands the pm-AMM resolution authority to a program PDA that no person controls, enforces an earliest-wins oracle evidence window (and permissionless timeout void + LP liquidity return) on-chain, and ends with a self-contained receipt that anyone can recompute in the browser or from the command line without trusting our servers. Alongside the working path, we publish every way it fails: a 103-variant local LiteSVM bench across 13 attack classes (naming all 4 misses and 3 watcher cases upfront), a demonstrated suppression attack against our own earliest-wins rule, real devnet markets that missed their window, and a dated log of design failures ([docs/decisions.md](docs/decisions.md)). This compares against the generic design of an hourly price market; we have not read or copied Strike's code.

## Observed on chain vs. built, not observed

### Observed on chain (Solana devnet)

| Capability | What was observed | Command or transaction |
|---|---|---|
| Program upgrade authority permanently frozen | Revoked via `solana program set-upgrade-authority … --final`; `Authority: none` on `ProgramData` `3rw1DRrB…`, receipts show `frozen: the program can never change` | [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet), `solana program show GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP --url devnet`, `docs/results/m4/freeze-authority.txt` |
| Hosted web app on Vercel | Deployed at <https://resolution-trust.vercel.app/> (`vercel.json`, `npm run web:build` → `web/dist`) | Live URL |
| Commit rules + sources hash & create pm-AMM market under PDA authority | 19 markets created on devnet; rules/sources hashes match rebuilt parameters; pm-AMM authority is PDA `6gHUw4Sh…` | `npm run stats`; e.g. `D1s6Mbed…` [create tx](https://explorer.solana.com/tx/3i2kNQawHfxsCu4YeZSrSNTGk1tssS4sYdg2d4Yv6TEjdXvH48ZWJobtBwDTq2sgfPrC72kbcSuj51btRjqEsRaB?cluster=devnet) |
| Void after timeout & return LP liquidity on devnet | Upgraded program ([deploy tx](https://explorer.solana.com/tx/5HSkSzaeAkVgRSi8ZACu9vkjXxeJHoMVPB2vtGqY5CGL2Fw4TK4aDzR7os8xF2ob5KePME7BnMrut8rRh9BFbqDU?cluster=devnet)); voided timed-out market `8nNKEcRu…` and returned `9.999999` of `10.000000` mUSDC to LP (`VOID, MATCH`) | [void tx](https://explorer.solana.com/tx/3rpG2utAa6PfevFYN2Tcf3sD88w9hoMV36uwrthF47Bwpou8nPsDqZY4Sq9waAoqyDUiYkhfPk5tc36EYFhoLcB8?cluster=devnet), [claim tx](https://explorer.solana.com/tx/2bowPwpibZkQobm8Gw3XDcJ7ZRAL6okhoRuqZjmz3MKFktvoLuLVskZ1dhm9vek7aRXoiX4ihYpTekatuvu1C8jQ?cluster=devnet), [redeem tx](https://explorer.solana.com/tx/66nxESHGXT3CJ7dz4iYeyBGLfLwFvxy277AcX832CyBhpN7tUAWnTDM5DV9vTtekRpAbYmwc3kHJNPi4xrw2yKQ1?cluster=devnet), `docs/results/m4/void-demo.txt` |
| Real Solflare browser create + deposit → Railway settlement → live receipt on Vercel | Real Solflare wallet (`EvwEEKgC…`) created & funded `D1s6Mbed…` on <https://resolution-trust.vercel.app/>; Railway keeper (`HN94h9hW…`) settled it to NO (`VERIFIED`, `MATCH`) | [create tx](https://explorer.solana.com/tx/3i2kNQawHfxsCu4YeZSrSNTGk1tssS4sYdg2d4Yv6TEjdXvH48ZWJobtBwDTq2sgfPrC72kbcSuj51btRjqEsRaB?cluster=devnet), [deposit tx](https://explorer.solana.com/tx/25JFmypuPPaunELYS5DCqcukefThzkuYNKSCc5xVcjPCTx6GoW5CVFUk5guKFFypt1EgKcTiozGJgttTfvpctcZH?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/2L1cFe1eU2PsaGXmtxMJbywRN3dvH2ahGGmyrz9V5tpKqWj6dxqsFp82E58SkxGSSRLSdjRBEWBPYskTiXXo8GPr?cluster=devnet), [receipt](https://resolution-trust.vercel.app/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr), `docs/results/m4/solflare-pass.md` |
| Always-on Railway keeper settles 4 consecutive markets & auto-voids 3 timed-out markets | Remote non-sleeping Railway worker (`resolution-trust-keeper`, `HN94h9hW…`, `sleepApplication: false`) discovered, submitted, and finalized 4 consecutive 300 s-window markets (`ffSqUuff…`, `EB4mRyUT…`, `9X3A839k…`, `D1s6Mbed…`) with `0` mismatches, and auto-voided 3 older timed-out markets (`Eo4RzHWs…`, `2SLQSugh…`, `9Nnv4H2o…`) | `docs/results/m4/keeper/railway/railway-logs.txt`, `verify-and-resolve-3.txt`, `docs/results/m4/solflare-pass.md` |
| Dedicated keeper wallet settles an earliest-wins market alone (earlier local run) | Wallet `BhEhgQG5…` discovered, submitted first in-window Pyth update, and finalized `2iwMrdTT…` to NO (`0` mismatches) | [submit tx](https://explorer.solana.com/tx/bVcsrP2XC1diopfW1SLmnPCsoyszTc6sxhms2mu9UM2cDAVE1DmBpFZZHKziDpmvWDcE97w4KBdvzcboiGTDUAB?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/2vnWnR4yC2aMdTku6zRpcHy4f7KhsVEee4CRMYLWaZfXVLDHJ5wVBttUBTSgTLfbeREy2uwiAjsGbcBB73fKYvFk?cluster=devnet), `docs/results/m4/keeper/keeper-dedicated.txt` |
| Direct creator override, rule edit, wrong feed, fake oracle, early/late/replay/double settle refused on-chain | Failed devnet transactions sent with preflight disabled (`Unauthorized`, `InstructionFallbackNotFound`, `WrongFeed`, `NotPythAccount`, `BeforeWindow`, `NotEarlier`, `AlreadyResolved`) | `npm run attack -- <name> <MARKET>`, [docs/attacks.md](docs/attacks.md) §A, §B, §E |
| Residual suppression attack succeeds without a watcher | Attacker skipped update #1 and finalized `GxgTAp9D…` from update #2 | [submit tx](https://explorer.solana.com/tx/2k9FB31Z7DyBvwybJpeaMumdE6H5aNB9c5L67p13LhHWaJwSsf5G5EQ1K6NveW7d58x2xuuAv73wgWaDdgje1JnU?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/3RTx7diiQe9P5zZoiQ4yoQynoV7oDtCL5A4F69uXQVCTsmc3achJTWWNJeeDCghs8qabys4sVY5SC7MkV7zFKDed?cluster=devnet), `docs/attacks.md` §F1 |
| Browser create → on-chain hash check → pm-AMM YES swap → receipt recomputation | 12/12 steps passed in headless Chromium against devnet (`Eo4RzHWs…`, YES moved `50.0%` → `55.9%`), using a **mock** Solflare registered via Wallet Standard | `npm run e2e`, `docs/results/m4/e2e.txt` |
| Score anchoring & version coexistence (v1 + v2) | `jup:POLY-3215008` verified for both v1 (38) and v2 (22) anchors without overwriting | `npm run verify -- POLY-3215008`, `docs/results/m2-clean-run/` |

### Built, not observed

| Item | What is built in this repo | What has **not** been observed yet |
|---|---|---|
| Real Solflare pm-AMM swap | Real Solflare create + deposit + Railway settle verified on `D1s6Mbed…`; browser pm-AMM swap (`50.0%` → `55.9%`) verified in `npm run e2e` with mock Solflare | No swap was placed on `D1s6Mbed…` before close |
| Dedicated paid RPC on Railway | `RT_RPC_URL` + `RT_RPC_FALLBACK` failover wired into `src/cli/keeper.ts` (secret query params redacted) | Currently pointed at public `https://api.devnet.solana.com` on Railway until a dedicated Helius/QuickNode devnet URL is set in Railway Variables |
| Real trader feedback | Protocol and blank log in [docs/user-check.md](docs/user-check.md) | 0 real trader sessions recorded yet |
| Wrong-outcome mismatch on-chain | `checkSettlement` / `checkVoid` flag mismatches in unit tests and local LiteSVM bench (`O01`–`O05`, `V09`) | An actual on-chain mismatch flag instruction (planned for M5; program gives no way to write a wrong outcome) |
| Single-side trader void refund | LPs recover matched YES+NO pairs via `void_market` + `claim_lp_residuals` + `redeem_pair` | Third-party `pm_amm` has no single-side void refund for unbalanced trader shares |
| Mainnet & non-SOL devnet runs | 6 Pyth devnet push feeds (`SOL`, `BTC`, `ETH`, `XAU`, `JUP`, `PYTH`) wired into `/create`, `/status`, CLI, and keeper | Mainnet deployment, security audit, and live devnet settlement of a non-SOL feed (all 19 devnet markets created so far are `SOL/USD`) |

## Docs & decisions log

- **[docs/decisions.md](docs/decisions.md)** — dated incident & architecture log (Pyth update selection & Hermes 401, earliest-wins & its demonstrated attack, duplicate-data bug, failed composite score, receipt reframing, void/timeout path).
- **[docs/bench.md](docs/bench.md)** — category definitions (`REFUSED`, `FLAGGED`, `HANDLED`, `NEEDS_WATCHER`, `MISSED`), 13 distinct classes / 103 variants in local LiteSVM, "Bad news first", and bench limits.
- **[LIMITS.md](LIMITS.md)** — honest boundaries of live data, devnet, test money, keeper uptime, single-side pm-AMM void limits, and unbuilt features.
- **[JUDGES.md](JUDGES.md)** — claim-by-claim commands, expected outputs, evidence links, and status (including reworded claim 6).
- **[docs/validation.md](docs/validation.md)** — pre-registered M3 validation of frozen v2, misses one by one, and baseline comparison.
- **[docs/keeper.md](docs/keeper.md)** — how the permissionless keeper works (dedicated RPC, failover, auto-void) and what it does not promise.
- **[docs/user-check.md](docs/user-check.md)** — protocol and log for real trader feedback (0 sessions yet).

## All commands

```bash
npm run bench                                      # offline local LiteSVM attack bench (13 classes / 103 variants, no keys)
npm run stats [-- --json]                          # live devnet counters (markets created, keeper-settled, voided, mismatches)
npm run web:dev                                    # start the web UI locally on http://localhost:5173
npm run web:build                                  # build web/dist for Vercel
npm run e2e                                        # headless Chromium e2e against devnet (uses mock Solflare + builder SOL)
npm run market -- create --minutes 6               # devnet: commit rules (300s default window), create pm-AMM market, add liquidity
npm run market -- void <PM_AMM_MARKET>             # devnet: void timed-out market and return LP liquidity as mUSDC
npm run keeper                                     # permissionless watcher: submit earliest update, finalize, or void after timeout
npm run market -- resolve <PM_AMM_MARKET>          # read-only on settled/voided market (recompute outcome vs rule)
npm run verify -- <MARKET_ID>                      # re-hash rules/sources and verify anchored scores
npm run quote  -- <PM_AMM_MARKET>                  # pm-AMM price alongside score/status
npm run trade  -- <PM_AMM_MARKET> yes|no 5         # buy on pm-AMM (3% max slippage vs SDK quote)
npm run score  -- POLY-3215008                     # v2 wording/venue score (+ optional anchor)
npm run validate [-- --baseline]                   # offline validation of frozen v2 on held-out set
npm run rescore -- docs/results/scores/*/*.json    # offline determinism check across all published snapshots
npm run attack -- <name> <PM_AMM_MARKET>           # send adversarial tx to devnet (docs/attacks.md)
npm test                                           # 65 TS tests + 13 Rust program tests
npm run typecheck                                  # TypeScript strict check
```

CLI write commands sign with `~/.config/solana/id.json` (`RT_WALLET`, `RT_RPC_URL`, and `RT_RPC_FALLBACK` override defaults). **No command requires a Hermes key or any third-party API key.**

## Deployed (Solana devnet)

| Component | Address |
|---|---|
| Resolution Trust program | `GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP` (upgraded 6 Dec 2026 with `void_market`, tx `5HSkSzae…`; **upgrade authority permanently frozen**, `Authority: none`, [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet)) |
| PREDICT pm-AMM program | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| Pyth SOL/USD push account | `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE` |
| Railway always-on keeper wallet (public key only) | `HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6` (`config/keepers.json`; secret stored only in Railway `RT_KEEPER_KEY_JSON`) |
| Earlier local dev keeper wallet (public key only) | `BhEhgQG5uwFwF4dv8ApSYcFo8LpAFFYqCdzneW7te1iu` (`config/keepers.json`) |

## Independence statement & neutral comparison

**What of Strike was reviewed:** On 6 Dec 2026 — *after* Resolution Trust's Solana program, earliest-wins settlement flow, `void_market` timeout path, 103-variant local LiteSVM bench, Vercel web app, and Railway keeper were already built and deployed — the project owner pasted **Strike's public README** into the conversation so we could understand positioning in the same hackathon track. We **did not inspect Strike's repository source code, Solana program code, or live demo**, and **no code, copy, or design assets were copied or adapted from Strike**. Both projects independently use the same public open-source hackathon stack: PREDICT pm-AMM / `@pm-amm/sdk` (MIT), Pyth's public devnet push accounts, Anchor, Solana web3.js/spl-token, and Vite.

**Neutral comparison (verified facts only; Strike column taken strictly from Strike's README, Resolution Receipts column backed by commands/txs in this repo):**

| Aspect | Strike (per Strike's README) | Resolution Receipts (this repo) |
|---|---|---|
| Primary format | Automated hourly SOL/USD strike ladder (`k ∈ {-0.8, 0, +0.8}`, model fair-value seed) + perp hedge sizing | Template-driven self-settling markets (SOL, BTC, ETH, XAU, JUP, PYTH) + independently recomputable receipts + Polymarket/Kalshi Resolution Profile (`/check`) |
| Oracle selection in window | First valid Pyth update submitted within 60 s after expiry (*"that window holds about two prices and a settler could pick either"*) | On-chain **earliest-wins** (`submit_evidence` + 60 s `finalize` correction delay; later/equal updates refused with `NotEarlier 6016`, residual no-watcher exposure `N01` disclosed) |
| Missed oracle window fallback | Creator can settle **manually by hand** from 15 min after expiry (*"trusts the creator: the program cannot re-check the declared price"*, flagged `MANUAL`) | **No manual creator override.** Permissionless `void_market` seals `outcome = VOID` after 60 s grace and releases LP reserves via `accrue` (LP matched pairs returned; single-side pm-AMM trader shares may not recover) |
| Program immutability | Upgrade authority status not stated in README | Upgrade authority **permanently frozen** on devnet (`Authority: none`, [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet)) |
| Testing & adversarial proof | 26 TS tests + 10 Rust tests + local validator e2e script | 65 TS tests + 13 Rust tests + offline keyless **103-variant / 13-class local LiteSVM attack bench** (`npm run bench`) + dated failure/decisions log (`docs/decisions.md`) |
| Judge SOL onboarding | Auto-created browser burner wallet + keeper-run rate-limited devnet SOL gas station via `ntfy.sh` | Solflare (Wallet Standard) + throwaway devnet wallet + retry airdrop + `faucet.solana.com` link + no-funds inspection path (no server-funded SOL faucet) |

## What is new vs. open-source reuse

All application, program, bench, and UI code in this repository was written during this hackathon. We **did not read or copy Strike's code**. Third-party open-source software, binaries, protocols, and datasets used (and declared here):

- **PREDICT pm-AMM & `@pm-amm/sdk`** (MIT, <https://github.com/sparkfun-labs/pm-amm>): on-chain AMM program invoked via CPI, SDK for quotes/swaps/liquidity withdrawal, and `bench/fixtures/pm_amm.so` (dumped once from devnet so `npm run bench` runs offline; see `bench/fixtures/README.md`).
- **Metaplex Token Metadata** (`bench/fixtures/mpl_token_metadata.so`, open source): dumped once from devnet because pm-AMM's `initialize_market` CPIs into it during offline bench runs.
- **Pyth Network** (`PriceUpdateV2` receiver account layout): decoded directly in Rust and TypeScript; no Pyth vendor SDK copied.
- **LiteSVM** (`litesvm`, MIT/Apache-2.0): local Solana VM used by `npm run bench`.
- **Wallet Standard** (`@wallet-standard/app`, `@wallet-standard/features`, `@solana/wallet-standard-features`): standard browser wallet discovery/signing interface used to connect Solflare without bundling a vendor adapter.
- **Standard dependencies:** `@anchor-lang/core`, `@solana/web3.js`, `@solana/spl-token`, `@noble/hashes`, `buffer`, `vite`, `tsx`, `typescript`, `playwright-core`.
- **Third-party market data snapshots (`data/`):** collected on 5 Dec 2026 from Jupiter Prediction's public API, Polymarket's Gamma API, and Kalshi's public API so `npm run validate` and `npm test` run offline.
