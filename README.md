# Resolution Receipts

**Launch self-settling Pyth price markets with an auditable receipt anyone can recompute — enforced by a permanently frozen Solana program (`Authority: none`) where no creator or admin can override the outcome.**

[Live demo ↗](https://resolution-trust.vercel.app/) · [Keeper status ↗](https://resolution-trust.vercel.app/status) · [Attack bench](docs/bench.md) · [Judge checklist](JUDGES.md) · [Decisions log](docs/decisions.md) · _Demo video: not yet recorded_

Solana devnet · PREDICT pm-AMM · Pyth (SOL, BTC, ETH, XAU, JUP, PYTH) · CI green ([run `47718209388`](https://github.com/Non19614/Resolution-Trust/actions/runs/47718209388))

---

## Who decided?

Five friends bet on a simple question: will SOL close above $55 at 5pm on Friday? The money goes into a pool. At 5:01, two people post two screenshots from two exchanges: 54.98 and 55.02. Someone says the person holding the pool is biased. Nobody can prove which price counts, because nobody agreed beforehand on the price source, the exact minute, or who gets to call it.

*Illustrative scenario, not a real event.*

The question was never hard. What was missing was agreeing, before the bet, on how it would be decided.

## What this does

Create a market from a template: asset, threshold, UTC time. Resolution Receipts commits the rules text and price-source specification as SHA-256 hashes on Solana before the event and locks pm-AMM resolution authority to a frozen program PDA. A verified Pyth update inside the window decides the outcome — the earliest submitted in-window update wins, and anyone can submit it. After settlement, anyone can recompute the receipt from the committed rule and on-chain price without trusting our servers. If a market cannot settle, anyone can void it after a 60 s grace period and matched LP liquidity returns via pm-AMM.

## What is real and what is simulated

| Area | What is real | What is simulated, test-only, or limited |
|---|---|---|
| **Chain & money** | Real Solana devnet transactions, frozen upgrade authority (`Authority: none`, [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet)), real PREDICT `pm_amm` CPIs, real Pyth devnet push feeds | **Devnet only.** Mock collateral (`mUSDC` from the pm-AMM faucet) and devnet SOL have zero real value. Neither Resolution Trust nor pm-AMM is audited. |
| **Market volume & trades** | Real on-chain pm-AMM swaps executed on devnet (`At9vQNAe…`, `6VTtK86W…`, and e2e test markets) | **Creator-seeded trades:** all demo liquidity (10–50 mUSDC) and demo swaps (`6VTtK86W…` 4 swaps, `At9vQNAe…` 3 swaps) were placed by the builder wallet (`GM432sJm…`), not organic users. |
| **Browser wallet pass vs. Playwright e2e** | **Real Solflare extension pass** on <https://resolution-trust.vercel.app/>: real Solflare (`EvwEEKgC…`) created & funded `D1s6Mbed…`, Railway keeper settled it to NO, and keyless `verify`/`resolve` passed (`docs/results/m4/solflare-pass.md`) | **`npm run e2e` uses a mock Solflare** registered via Wallet Standard (`web/e2e/run.ts`) because headless Chromium cannot drive the real extension. The e2e pass verifies pm-AMM swap (`50.0%` → `55.9%`); no swap was placed on real-Solflare market `D1s6Mbed…` before close. |
| **Keeper hosting** | Always-on worker running on **Railway** (`resolution-trust-keeper` / `keeper`, wallet `HN94h9hW…`, `sleepApplication: false`), live-verified settling 5 remote markets and auto-voiding 3 timed-out markets | Runs on Railway's hobby/trial tier pointed at public `https://api.devnet.solana.com` with retry/failover (`RT_RPC_FALLBACK`); **no uptime SLA**. |
| **Attack bench (`npm run bench`)** | Real compiled Solana binaries (`resolution_trust.so`, devnet-dumped `pm_amm.so` and `mpl_token_metadata.so`) executed offline in local LiteSVM across 103 scripted variants | **Synthetic accounts:** Pyth `PriceUpdateV2` accounts, collateral mint, wallets, clock, and corrupted-state bytes (`O01`–`O05`, `V09`) are written via LiteSVM `setAccount` — no Pyth/Wormhole signature check or network runs in the bench. |
| **External venue check (`/check` & `validate`)** | `/check` reads live Polymarket/Kalshi rules from Jupiter Prediction API; `npm run validate` reproduces our negative validation of the old composite score | Validation snapshots (`data/`) were captured once on 5 Dec 2026 so `npm run validate` runs offline. External venues have no on-chain receipt. |

## Known limitations: read before you believe us

1. **Devnet only, test collateral, unaudited:** runs exclusively on Solana devnet with mock USDC (`mUSDC`); neither our program nor third-party `pm_amm` is audited.
2. **Void limit for single-side holders:** if a market cannot settle and is voided via `void_market`, **only LP liquidity (matched YES+NO pairs) is returned** (`9.999999` of `10` mUSDC proven on devnet market `8nNKEcRu…`). **Single-side YES or NO holders may be unable to recover their funds**, because third-party `pm_amm` has no single-side void refund instruction — only `redeem_pair` (1 YES + 1 NO → 1 USDC).
3. **Watcher assumption & 4 missed attacks:** earliest-wins settlement only compares updates actually submitted on-chain. Without an honest watcher submitting the earliest in-window update, an attacker can settle from a later in-window update and post-settlement checks still say `MATCH` (`N01`, demonstrated on devnet on `GxgTAp9D…`). Our Railway keeper mitigates this when online, but carries no uptime guarantee. All 4 missed variants (`G05`, `N01`, `N04`, `N06`) and 3 watcher-dependent variants (`N02`, `N03`, `N05`) are listed first in [docs/bench.md](docs/bench.md).
4. **Creator-seeded demo trades & mock Solflare in e2e:** demo market price movement comes from builder-wallet swaps, not organic traders; automated browser e2e (`npm run e2e`) uses a Wallet Standard mock Solflare, while the real Solflare extension pass (`D1s6Mbed…`) covered create + liquidity deposit + Railway settlement + receipt without a trade before close.
5. **UI sell/claim & non-SOL feeds not yet exercised live on devnet:** `yesToUsdc`/`noToUsdc` sell quoting (`estimateSellOutput`, verified to the micro-USDC against `pm_amm.so` in LiteSVM), `claimWinnings`, and 5 additional Pyth devnet feeds (`BTC`, `ETH`, `XAU`, `JUP`, `PYTH`) are wired into the UI/keeper and covered by unit tests, but all 21 devnet markets so far are `SOL/USD` and no standalone devnet sell/claim tx is recorded yet.
6. **Old composite wording score failed validation:** on held-out Polymarket markets, frozen v2 achieved `AUC 0.54` (95% CI `0.45`–`0.64`) and lost to a keyword check (`docs/validation.md`); Kalshi has no public dispute dataset and is marked not validated. The UI replaces the score with a factual **Resolution Profile**.
7. **Unrecorded submission items:** demo video is not yet recorded, real trader feedback (`docs/user-check.md`) has `0` recorded sessions, and `docs/sources.md` (JUDGES Claim 1) is still `planned`.

---

## Try it in 60 seconds

1. **No wallet, no devnet SOL:** open <https://resolution-trust.vercel.app/> and press **Try without a wallet** to inspect the pre-settled real Solflare receipt ([`D1s6Mbed…` ↗](https://resolution-trust.vercel.app/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr)), the voided + LP-returned receipt ([`8nNKEcRu…` ↗](https://resolution-trust.vercel.app/receipt/8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ)), [keeper status ↗](https://resolution-trust.vercel.app/status), or the [103-variant bench ↗](https://resolution-trust.vercel.app/bench).
2. **With a devnet wallet:** connect Solflare (set to Devnet) or the throwaway browser wallet, grab devnet SOL via the retry airdrop / [faucet.solana.com ↗](https://faucet.solana.com/) and 1-click test `mUSDC`, pick a Pyth template on `/create`, preview the rules & SHA-256 hashes, publish, trade/sell/claim/redeem on `/market/<addr>`, and verify the receipt on `/receipt/<addr>`.

### Keyless verification commands (no wallet, no API keys)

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
npm test                                                                        # 65 TypeScript tests + 13 Rust program tests
npm run typecheck                                                               # strict TypeScript check
npm run web:build                                                               # production Vite bundle
```

*Each command above was run from a fresh clone (`git clone` + `npm ci`) with `RT_WALLET=/nonexistent` on 7 Dec 2026 (commit `dc0abf7`) and exited 0. Interactive and devnet write commands listed under **All commands** require a browser or a funded devnet wallet.*

- **Real Solflare + Railway keeper devnet receipts:**
  - [`D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr`](https://resolution-trust.vercel.app/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr) (created via real Solflare on Vercel — [create tx](https://explorer.solana.com/tx/3i2kNQawHfxsCu4YeZSrSNTGk1tssS4sYdg2d4Yv6TEjdXvH48ZWJobtBwDTq2sgfPrC72kbcSuj51btRjqEsRaB?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/2L1cFe1eU2PsaGXmtxMJbywRN3dvH2ahGGmyrz9V5tpKqWj6dxqsFp82E58SkxGSSRLSdjRBEWBPYskTiXXo8GPr?cluster=devnet))
  - [`ffSqUuffxkFXc6Nwq92CkevMJynoXTXPsPdm27XML5h`](https://resolution-trust.vercel.app/receipt/ffSqUuffxkFXc6Nwq92CkevMJynoXTXPsPdm27XML5h) ([submit tx](https://explorer.solana.com/tx/pCrQVksQrKJADposu9zoRWpKwcPCPJdAweepXM4CeHnAhicbWRDtd8JW5dsB9Js6Zdh5LmcZU3AoTAs8hJanW8g?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/4iT9b8pDGaUiwuFQUpZ49Lu7VcBXxeAVG4X7U21DwoZqJmvratHsBnDeMKZshhouNHHqLsZzN28aK4rv61GoSt1z?cluster=devnet))
  - [`EB4mRyUTM5tM2LhiFvZJtNjBMxYPg8dPDZVfWPMWhz6D`](https://resolution-trust.vercel.app/receipt/EB4mRyUTM5tM2LhiFvZJtNjBMxYPg8dPDZVfWPMWhz6D) ([submit tx](https://explorer.solana.com/tx/2SARcx6gG8sMLqrHtXpbxVsQGiSQD9mbUCvfuWLp4DWwWgKVKFECcgX2SdkQomH15keVUWhczNVPx2Ljgsyg1SmN?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/61U9XtYeXib3h4yDXQ8Y5q9Jjmqa98UHLQ9ELz15HZBYhJvd7VFRDWaCQ98U53hnGRtZ7H9gjFdRk7UUfuXgr6Vd?cluster=devnet))
  - [`9X3A839k3ftae5PEhZD35kVsDxkv6HngDRBFC5aJWhHj`](https://resolution-trust.vercel.app/receipt/9X3A839k3ftae5PEhZD35kVsDxkv6HngDRBFC5aJWhHj) ([submit tx](https://explorer.solana.com/tx/3DiwEy9GNE6SFgPzokmBPWkZVvBsTpLk3pXeFekGuihrLmMuDbTU1E6dQqh8ej4oSELddwEqEXjte9FZnRPuLd3D?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/2pfkHLdDZVUztQQicbCG8dc9Xs9reqJ6cRBprTejhDratPEKrXCMjJtvoiu34Sb2NkBUx8jV8P8zGnPCRZMPALK8?cluster=devnet))
  - [`Akxk2bMNMKoQu1SQYTbsPGb1uYzLGS1g7GEz8crnivHY`](https://resolution-trust.vercel.app/receipt/Akxk2bMNMKoQu1SQYTbsPGb1uYzLGS1g7GEz8crnivHY) (settled YES by Railway keeper — [submit tx](https://explorer.solana.com/tx/2iTVNmkHNVS3feNcaJbfepRoVrFVpMMMxzwqh7SeJuXgc6i51nysYACqD7rxpY9tZLHxXLwEwr6YprDKGB8KJxmi?cluster=devnet), [finalize tx](https://explorer.solana.com/tx/2DK5a5uUtAhQv71Avds7MB6zteqwN8zC23zumzDACcTUXVitj5HgH2Aw3rUB3VZCCsuRscrRJ3sgRh12dsoXmb6P?cluster=devnet))
- **Voided + LP liquidity returned devnet receipt:** [`8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ`](https://resolution-trust.vercel.app/receipt/8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ) (`9.999999` of `10.000000` mUSDC returned — [void tx](https://explorer.solana.com/tx/3rpG2utAa6PfevFYN2Tcf3sD88w9hoMV36uwrthF47Bwpou8nPsDqZY4Sq9waAoqyDUiYkhfPk5tc36EYFhoLcB8?cluster=devnet), [claim tx](https://explorer.solana.com/tx/2bowPwpibZkQobm8Gw3XDcJ7ZRAL6okhoRuqZjmz3MKFktvoLuLVskZ1dhm9vek7aRXoiX4ihYpTekatuvu1C8jQ?cluster=devnet), [redeem tx](https://explorer.solana.com/tx/66nxESHGXT3CJ7dz4iYeyBGLfLwFvxy277AcX832CyBhpN7tUAWnTDM5DV9vTtekRpAbYmwc3kHJNPi4xrw2yKQ1?cluster=devnet)).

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

**Live devnet counters (`npm run stats`, snapshot on 7 Dec 2026):** `21` markets created (`14` earliest-wins, `7` legacy), `14` settled (`6` by dedicated keeper wallets — including `5` settled by the always-on Railway keeper `HN94h9hW…` — and `8` by builder wallet), `4` voided, `3` open, `0` awaiting void, **`0` mismatches**, **`0` receipt failures** across all `18` terminal markets, and **`program upgrade authority frozen`**.

**Honest negative result (the old composite score, `npm run validate -- --baseline`):** on held-out past Polymarket markets, frozen v2 flags `53%` of disputed markets (95% CI 39%–68%) and `41%` of clean ones (33%–48%), precision `1.0%` vs `0.78%` base rate, AUC `0.54` (0.45–0.64), and loses to a keyword check (`docs/validation.md`). In the UI, the composite score is **replaced by a Resolution Profile of verifiable facts**; the old score remains only inside a clearly labelled **Wording panel** on `/check` with the validation warning, and **Kalshi is marked not validated**.

---

## Why Solana

Self-settling prediction markets with cryptographic receipts require three primitives in one atomic transaction: cheap account creation so every market can store its `Record`, `Evidence`, and pm-AMM accounts on-chain before the event; synchronous CPI composition so a frozen PDA (`6gHUw4Sh…`) owns the pm-AMM market authority and executes settlement or accrual without human signers; and on-chain Pyth `PriceUpdateV2` push accounts readable directly inside the settlement instruction with zero API keys or off-chain relays. Solana's upgradeable loader also lets us permanently revoke upgrade authority (`Authority: none`, [freeze tx](https://explorer.solana.com/tx/2LGE79wtVtZ4KAtXMucU9sCj42YCwwEHJEanhJZeFnQc3Z9QAAefVeJEBR2pPhNTTKVRYtw3We8B8BAVqyro5wZN?cluster=devnet)), turning "no one can edit committed rules" into an on-chain fact anyone can verify with `solana program show`.

## How we use pm-AMM

Resolution Receipts uses the **PREDICT pm-AMM** (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`) as its full pricing and liquidity engine, while locking resolution authority strictly to our frozen program PDA (`6gHUw4ShktfWy6hwA2NC5G2YbnLkrei9B44iRtgoxmxe`):

| pm-AMM instruction | How Resolution Receipts uses it | Observed devnet transaction / status |
|---|---|---|
| `initialize_market` | Invoked via PDA-signed CPI inside `create_market` after validating rules/sources hashes, strike, window, and future `end_ts` | Observed on-chain — e.g. real Solflare market `D1s6Mbed…` [create tx](https://explorer.solana.com/tx/3i2kNQawHfxsCu4YeZSrSNTGk1tssS4sYdg2d4Yv6TEjdXvH48ZWJobtBwDTq2sgfPrC72kbcSuj51btRjqEsRaB?cluster=devnet) |
| `deposit_liquidity` | Creator seeds initial test mUSDC liquidity immediately after market creation | Observed on-chain — e.g. `D1s6Mbed…` [deposit tx](https://explorer.solana.com/tx/25JFmypuPPaunELYS5DCqcukefThzkuYNKSCc5xVcjPCTx6GoW5CVFUk5guKFFypt1EgKcTiozGJgttTfvpctcZH?cluster=devnet) |
| `swap` (`usdcToYes` / `usdcToNo`) | Buy YES or NO with accrued-reserve quotes (`accruedReserves`, 3% max slippage) in CLI and `/market/<addr>` | Observed on-chain — e.g. `At9vQNAe…` [YES buy](https://explorer.solana.com/tx/5RVrXtjMGaCG2Zy6WTZyydc9teVmxgzmFZziP6V84xjAEq5DetmrjQc8msmiXvHZJ1bFxF8kbnRi8bEnVi63TJJu?cluster=devnet), [NO buy](https://explorer.solana.com/tx/483fgBado6kLzMexCpWJmpthsqjzm2wdLkSoeQxo3ZDTmXWrzTupWWtGPamgxVMU9BkVQuz5jgaUVQfekE5dyY7K?cluster=devnet), [YES buy #2](https://explorer.solana.com/tx/3ZwHBtHxFyxBTKQSCrjQeJqPCwT6pfeTvRGForvNTzMQ6hmXmLnrLpuBwPbVTViKky1Mh34EtinHWdJuTMR5zDF9?cluster=devnet) |
| `swap` (`yesToUsdc` / `noToUsdc`) & `claim_winnings` | Sell shares before expiry (`estimateSellOutput`, exact to the micro-USDC against `pm_amm.so` in local LiteSVM) and claim 1 mUSDC per winning share after settlement on `/market/<addr>` | Built in UI (`web/src/pages/market.ts`); sell quote verified in local LiteSVM + unit tests; standalone devnet tx not yet recorded |
| `resolve_market` | Invoked via PDA-signed CPI inside `finalize` using the earliest in-window Pyth update; direct creator calls fail with `Unauthorized (6008)` | Observed on-chain — e.g. Railway keeper on `D1s6Mbed…` [finalize tx](https://explorer.solana.com/tx/2L1cFe1eU2PsaGXmtxMJbywRN3dvH2ahGGmyrz9V5tpKqWj6dxqsFp82E58SkxGSSRLSdjRBEWBPYskTiXXo8GPr?cluster=devnet); creator override refused [tx](https://explorer.solana.com/tx/22t8e9cxidLcj5gYTK31GykaiWabZzKRWNwPmaWqYYceCeFUccFozqANVPhM3utLrFkY8mY6edm5QAUYTa5rrsC8?cluster=devnet) |
| `accrue`, `claim_lp_residuals`, `redeem_pair` | `void_market` CPIs into `accrue` on timed-out markets; LPs reclaim matched YES+NO pairs as mUSDC (`redeem_pair` is also exposed anytime in `/market/<addr>`) | Observed on-chain — `8nNKEcRu…` returned `9.999999` of `10` mUSDC: [void+accrue](https://explorer.solana.com/tx/3rpG2utAa6PfevFYN2Tcf3sD88w9hoMV36uwrthF47Bwpou8nPsDqZY4Sq9waAoqyDUiYkhfPk5tc36EYFhoLcB8?cluster=devnet), [claim](https://explorer.solana.com/tx/2bowPwpibZkQobm8Gw3XDcJ7ZRAL6okhoRuqZjmz3MKFktvoLuLVskZ1dhm9vek7aRXoiX4ihYpTekatuvu1C8jQ?cluster=devnet), [redeem](https://explorer.solana.com/tx/66nxESHGXT3CJ7dz4iYeyBGLfLwFvxy277AcX832CyBhpN7tUAWnTDM5DV9vTtekRpAbYmwc3kHJNPi4xrw2yKQ1?cluster=devnet) |

## Docs & decisions log

- **[JUDGES.md](JUDGES.md)** — claim-by-claim commands, expected outputs, evidence links, and status (including Claim 16 CI green and Claim 17 no-admin-override / frozen authority).
- **[LIMITS.md](LIMITS.md)** — full limits of live data, devnet, test collateral, keeper uptime, single-side pm-AMM void limits, and unbuilt features.
- **[docs/bench.md](docs/bench.md)** — category definitions (`REFUSED`, `FLAGGED`, `HANDLED`, `NEEDS_WATCHER`, `MISSED`), 13 distinct classes / 103 variants in local LiteSVM, "Bad news first", and bench limits.
- **[docs/decisions.md](docs/decisions.md)** — dated incident & architecture log (Pyth update selection & Hermes 401, earliest-wins & demonstrated attack, duplicate-data bug, failed composite score, receipt reframing, void/timeout path).
- **[docs/design-system.md](docs/design-system.md)** — web UI token system, loading states, animations, and responsive components (`docs/evidence/ui/` holds 390px and 1280px before/after screenshots).
- **[docs/validation.md](docs/validation.md)** — pre-registered M3 validation of frozen v2, misses one by one, and baseline comparison.
- **[docs/keeper.md](docs/keeper.md)** — how the permissionless keeper works (dedicated RPC, failover, auto-void) and what it does not promise.
- **[docs/user-check.md](docs/user-check.md)** — protocol and log for real trader feedback (`0` sessions yet).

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
npm test                                           # 65 TS tests + 13 Rust program tests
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
| Pyth push accounts (devnet) | `SOL/USD` `7UVimffx…`, `BTC/USD` `4cSM2e6r…`, `ETH/USD` `42amVS4K…`, `XAU/USD` `2uPQGpm8…`, `JUP/USD` `7dbob1ps…`, `PYTH/USD` `8vjchtMu…` (`src/constants.ts`) |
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

All application, program, bench, and UI code in this repository was written during this hackathon in vanilla TypeScript and CSS (no frontend UI framework). We **did not read or copy Strike's code**. For the **Archival Folio** UI redesign ([docs/design-research.md](docs/design-research.md), [docs/design-system.md](docs/design-system.md), before/after screenshots and walkthrough recording in [docs/evidence/ui/](docs/evidence/ui/)), three third-party MIT-licensed projects (`veto`, `accord`, `oathline`) were studied read-only for design principles only — **zero source files, text, icons, images, or names were copied from them**. Declared reuse and third-party open-source software, fonts, icons, binaries, protocols, and datasets:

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
