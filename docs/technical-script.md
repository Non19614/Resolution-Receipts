# Technical Video Script (3:30 — Resolution Receipts)

**Target audience:** Protocol engineers, security reviewers, and technical judges.  
**Target length:** 3 minutes 30 seconds (~500 words + live terminal output).  
**Setup before recording:** Open two windows side-by-side or switch cleanly between:
1. Browser tabs pre-loaded:
   - <https://resolution-trust.vercel.app/receipt/BnKzrA4cAfFzYb1MfBz8pT3ABY9yoUWZZR5Yod3DHKz8> (`XAU/USD` Gold, settled YES by Railway keeper)
   - <https://resolution-trust.vercel.app/market/At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo> (`SOL/USD`, live pm-AMM market with 3 external wallets)
   - <https://resolution-trust.vercel.app/status> (live Railway keeper telemetry & Pyth freshness)
2. Terminal in a clean clone of `https://github.com/Non19614/Resolution-Receipts.git` with large font (`16–18pt`).

---

## 0:00 – 0:45 | On-Chain Architecture & Frozen Authority

**Terminal command to run live:**
```bash
solana program show GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP --url devnet
```
*(Highlight `Authority: none` in the output.)*

**Narration:**
> This is the technical walkthrough for Resolution Receipts — an Anchor program on Solana devnet that locks prediction-market resolution rules before trading opens and removes admin price-picking.
>
> First, verify the binary itself: `solana program show GVwDtXTz…` returns `Authority: none`. The upgrade authority is permanently revoked on devnet. The program has exactly six instructions (verified in `src/idl/resolution_trust.json` and `programs/resolution_trust/src/lib.rs`) — `anchor_score`, `create_market`, `submit_evidence`, `finalize`, `resolve`, and `void_market`. There is no instruction to edit committed rules or change an outcome after creation.
>
> When `create_market` executes, it validates a future `end_ts`, a `10–3600` second settlement window, a `1–1000` bps confidence cap, and non-zero SHA-256 `rules_hash` and `sources_hash`. Then it CPIs into third-party PREDICT `pm_amm::initialize_market`, binding the pm-AMM market's resolution authority exclusively to our program PDA (`6gHUw4Sh…`). Any direct creator call to `pm_amm::resolve_market` fails on-chain with `Unauthorized (6008)`.

---

## 0:45 – 1:45 | PREDICT pm-AMM CPIs, Multi-Asset Pyth & Void Path

**Visual:** Show `/market/At9vQNAe…` briefly (point out live accrued pm-AMM reserves, plain-language ticket sentence, and 3 external wallets from Telegram trading both YES and NO), then switch to `/receipt/BnKzrA4c…` (`XAU/USD` Gold settled YES by Railway keeper `HN94h9hW…`) and `/status`.

**Narration:**
> We use PREDICT `pm_amm` across the entire lifecycle: `initialize_market`, `deposit_liquidity`, `swap` for both buys and sells against time-decayed accrued reserves — scaling reserves by $\sqrt{(T-t)/(T-t_0)}$ to match pm-AMM's on-chain curve — `resolve_market`, `claim_winnings`, and `accrue` / `claim_lp_residuals` / `redeem_pair` on voided markets.
>
> For settlement, our program decodes Pyth `PriceUpdateV2` accounts directly on-chain — checking owner `rec5EKMG…`, `VerificationLevel::Full`, feed ID, publish time inside `[end_ts, end_ts + window]`, and confidence ratio — with zero off-chain API keys. Anyone can call `submit_evidence`; the program keeps strictly the earliest `publish_time` (`NotEarlier 6016` refuses later or equal updates). After the window plus a 60-second correction delay, anyone calls `finalize`, which reads only the recorded `Evidence` account and CPIs `pm_amm::resolve_market`.
>
> Our always-on Railway keeper (`HN94h9hW…`) has settled four Pyth feeds end-to-end on devnet: `SOL/USD`, `BTC/USD`, `ETH/USD`, and `XAU/USD` Gold (`BnKzrA4c…`, settled YES `+17` seconds into its window). If no valid Pyth update lands at all, `void_market` seals `outcome = VOID` after a 60-second grace period and invokes `pm_amm::accrue` so LPs recover matched pairs (`9.999999` of `10` mUSDC verified on `6FobgN7B…`), while we explicitly warn traders before buying that third-party `pm_amm` has no single-side void refund.

---

## 1:45 – 2:35 | Keyless Independent Verification & Receipt JSON API

**Terminal commands to run live (no wallet, no API keys):**
```bash
RT_WALLET=/nonexistent npm run verify -- BnKzrA4cAfFzYb1MfBz8pT3ABY9yoUWZZR5Yod3DHKz8
RT_WALLET=/nonexistent npm run market -- resolve BnKzrA4cAfFzYb1MfBz8pT3ABY9yoUWZZR5Yod3DHKz8
curl -sS https://resolution-trust.vercel.app/api/receipt/BnKzrA4cAfFzYb1MfBz8pT3ABY9yoUWZZR5Yod3DHKz8 | jq '{verified, phase, outcome: .settled.outcome, settler: .settled.settler, checks: (.checks | length), failing}'
npm run stats
```

**Narration:**
> No one has to trust our frontend or API. With `RT_WALLET=/nonexistent`, `npm run verify` pulls the on-chain `Record` for `XAU/USD` market `BnKzrA4c…`, rebuilds the exact v2 rules and sources documents from the enforced on-chain parameters, and confirms both SHA-256 hashes and pre-event commitment — `VERIFIED`.
>
> `npm run market -- resolve` recomputes the winning side directly from the settling Pyth update (`$3778.625 > $3775.70`) and compares record, pm-AMM payout, and rule — `MATCH`.
>
> For external apps that want to embed receipts, `GET /api/receipt/<market>` is a zero-dependency Node serverless endpoint that reads the exact Borsh account offsets over Solana RPC and returns all 8 checks as CORS JSON — `verified: true, failing: []`. And `npm run stats` confirms live devnet totals (read the live output on camera; as of 8 Dec 2026: `33` markets created, `24` settled, `6` voided, `3` open, `0` mismatches, and `0` receipt failures across `30` terminal markets).

---

## 2:35 – 3:30 | Offline 103-Variant LiteSVM Attack Bench & Structural Limits

**Terminal command to run live:**
```bash
npm run bench
```
*(Scroll briefly over the summary and the `Needs a watcher` / `MISSED` rows.)*

**Narration:**
> Finally, `npm run bench` executes 103 deterministic attack variants across 13 classes inside local LiteSVM against the real compiled binaries — `resolution_trust.so`, devnet-dumped `pm_amm.so`, and `mpl_token_metadata.so` — with zero cloned mainnet accounts and zero network calls.
>
> 68 attacks are refused on-chain, 10 impossible corrupted states are flagged by receipt recomputation, and 18 are controls and void-recovery checks. We put the bad news first: 4 variants are `MISSED` (`G05`, `N01`, `N04`, `N06`) and 3 are `NEEDS_WATCHER` (`N02`, `N03`, `N05`).
>
> Under attack `N01`, if no honest watcher submits the earliest in-window Pyth update, an attacker can settle from a later real in-window update and recomputation still returns `MATCH`. Operationally, our live Railway keeper (`HN94h9hW…`) fills that watcher role on devnet across SOL, BTC, ETH, and XAU — it carries no uptime SLA, and `N01` remains a structural property of on-chain earliest-wins.
>
> Everything — `76` TypeScript tests, `13` Rust program tests, the 103-variant bench, and `web:build` — is green in CI and reproducible from a fresh clone. Thank you.
