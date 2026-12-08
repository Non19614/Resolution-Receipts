# Full Verification Report

**Date:** 7 Dec 2026 (`06:35Z`–`06:48Z`)  
**Commit tested:** [`d7126e1`](https://github.com/Non19614/Resolution-Receipts/commit/d7126e182e3796e50f998c179762786f4d6f7c7c) (`origin/master`)  
**Live URL audited:** <https://resolution-trust.vercel.app/>  
**Solana program (devnet, frozen):** `GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP` (`Authority: none`)  
**Environment:** macOS, Node `v20.20.2`, npm `10.8.2`, Cargo/Rust local toolchain, headless Chromium via `playwright-core`.

Every result below was executed live during this session. No numbers, transaction signatures, or outputs were invented.

---

## 1. Fresh-Clone Verification (`/tmp/rt-fresh-verify`)

Cloned `https://github.com/Non19614/Resolution-Receipts.git` (then named `Resolution-Trust`, which redirects via GitHub) into an empty directory `/tmp/rt-fresh-verify` (`git rev-parse HEAD` = `d7126e182e3796e50f998c179762786f4d6f7c7c`) and ran all 7 commands in order:

| # | Command | Result | Observed Output |
|---|---|---|---|
| 1 | `npm ci` | **PASS** | Clean install succeeded (`npm warn EBADENGINE` for transitive `commander@15.0.0` preferring Node `>=22.12.0` on `v20.20.2`; exit 0) |
| 2 | `npm run typecheck` | **PASS** | `tsc --noEmit` — 0 errors |
| 3 | `npm test` | **PASS** | **65/65 TypeScript tests passed**, **13/13 Rust program tests passed** (0 failed) |
| 4 | `npm run bench` + `git diff --exit-code` | **PASS** | **103 variants across 13 distinct attack classes**: `68 REFUSED, 10 FLAGGED, 18 HANDLED, 3 NEEDS_WATCHER, 4 MISSED`; **0 bytes diff** vs `docs/results/bench.json`, `web/public/bench.json`, and `docs/bench.md` |
| 5 | `npm run web:build` | **PASS** | Built `web/dist` cleanly (`index.css` 20.40 kB / 5.20 kB gzip, `index.js` 733.78 kB / 204.62 kB gzip) |
| 6 | `RT_WALLET=/nonexistent npm run stats` | **PASS** | Keyless read from devnet: `25` markets created (`18` earliest-wins, `7` legacy), `17` settled, `4` voided, `4` open, **`0` mismatches**, **`0` receipt failures**, `program upgrade authority frozen` |
| 7 | `npm run e2e` | **PASS** | **12 of 12 steps passed** against Solana devnet (created `BPC1rnhXm57hB5cnW3Nde9LfB1u1XSPptDjPpWyP3c8g`, matched on-chain SHA-256 rules hash `6f50a8b1bd83ad9c…`, bought YES `50.0% → 55.9%`, verified receipt). *Note:* external pm-AMM mUSDC faucet hit its 24h cap, so `web/e2e/run.ts` used its builder-wallet devnet mUSDC transfer fallback (logged explicitly in output) |

### Number comparison vs `README.md`, `docs/bench.md`, and `JUDGES.md`

| Metric | Fresh Clone (7 Dec 2026) | `README.md` | `docs/bench.md` | `JUDGES.md` | Match? |
|---|---|---|---|---|---|
| TS unit tests | **65 passed, 0 failed** | 65 TS tests | n/a | 65 TS tests (Claim 16) | **Exact match** |
| Rust program tests | **13 passed, 0 failed** | 13 Rust tests | n/a | 13 Rust tests (Claim 16) | **Exact match** |
| Bench classes / variants | **13 / 103** | 13 / 103 | 13 / 103 | 13 / 103 | **Exact match** |
| Bench breakdown | **68 REFUSED, 10 FLAGGED, 18 HANDLED, 3 NEEDS_WATCHER, 4 MISSED** | 68 / 10 / 18 / 3 / 4 | 68 / 10 / 18 / 3 / 4 | 68 / 10 / 18 / 3 / 4 | **Exact match (zero diff)** |
| Program upgrade authority | **frozen (`Authority: none`)** | `Authority: none` | n/a | `Authority: none` (Claim 17) | **Exact match** |
| Receipt mismatches / failures | **0 / 0** | 0 | n/a | 0 | **Exact match** |
| Devnet markets created (`npm run stats`) | **25** during fresh clone (**26** after §2 runs) | Live counter on `/status` | n/a | 19 (6 Dec snapshot) → updated to 26 in 7 Dec log | **Expected live growth** (+7 new markets created across e2e & §2 verification, all 0 mismatches) |
| Keeper-settled markets (`npm run stats`) | **10** (after §2 runs: `HN94h9hW…` + `BhEhgQG5…`) | Live counter on `/status` | n/a | 5 (6 Dec snapshot) → updated to 10 in 7 Dec log | **Expected live growth** (Railway keeper settled 5 additional markets autonomously with 0 mismatches) |

---

## 2. Live Solana Devnet Lifecycle & Manual Attacks

### A. Full Settled Lifecycle — Market M1 (`SOL/USD > $61.88 at 2026-12-07T06:42Z`, 60 s window)

- **Market address:** [`HQN61GvPuRmyKkFx7DoP1bwGQuSv3kqxBoUNupLuNyqx`](https://explorer.solana.com/address/HQN61GvPuRmyKkFx7DoP1bwGQuSv3kqxBoUNupLuNyqx?cluster=devnet)
- **Live browser receipt:** <https://resolution-trust.vercel.app/receipt/HQN61GvPuRmyKkFx7DoP1bwGQuSv3kqxBoUNupLuNyqx>
- **Rules SHA-256 (committed on-chain `371 s` before event, slot `530374232`):** `d1858837f0f96d8d65d45b7d9cc75cc3bccba94ea1d1cd400faeda0e070ae2b3`

| Step | Result | Observed Detail | Solana Explorer Tx |
|---|---|---|---|
| Create from template (`SOL/USD`, 5 min, 60 s window) | **PASS** | Rules & sources hashes matched on-chain; pm-AMM authority locked to PDA `6gHUw4Sh…` | [`3MGLtbUo…`](https://explorer.solana.com/tx/3MGLtbUoU8ZN8Wsu6Q7szuyV2BMewzmtXo1Q6rsvnZbqfhzMjsoFKV6okDveFX2JroVkuxzhKo6dzVfJbd4TXsu6?cluster=devnet) |
| Deposit LP liquidity (`10 mUSDC`) | **PASS** | Bootstrapped pm-AMM at 50/50 | [`EWjAYpoC…`](https://explorer.solana.com/tx/EWjAYpoC8LJLozYeCQmoGA5LgiatXBQB5s946vYPF8Jd6fwEPQTHMUxboMkHbrrMR2N4DWEEseBBrjtADdZDZRq?cluster=devnet) |
| Buy YES (`3.00 mUSDC`) | **PASS** | Received `5.385606 YES` (`mUSDC 432.999999 → 429.999999`) | [`5YuWraEd…`](https://explorer.solana.com/tx/5YuWraEdgevwKX8B48hY68ogwQSmZ9fziux9eHprRCnbom2QdxeWr9wo2wrufGqomhjSWKHCFD1i9VVoBLsKAUfK?cluster=devnet) |
| Buy NO (`2.50 mUSDC`) | **PASS** | Received `5.391246 NO` (`mUSDC 429.999999 → 427.499999`) | [`5QEBzCLL…`](https://explorer.solana.com/tx/5QEBzCLLM3zqPBgwoUk59ZAN5fRP27EuDRW4XyT9VyrZJpuDKyFtbSxdVWdJF1hoFNszdsWQdhpjxsvfHkyBLgAm?cluster=devnet) |
| Sell YES (`1.000000 YES → mUSDC`) | **PASS** | Received `0.480822 mUSDC` vs `0.4809` accrued quote (`YES 5.385606 → 4.385606`, `mUSDC 427.499999 → 427.980821`) | [`e6mxT5CF…`](https://explorer.solana.com/tx/e6mxT5CF6WVDZNpE1Cg9DQgK7Y4oeJ1qsoSdhhJYULaE7hyp7u1nr6ph5wTk5VfoqE4MoPzjPK8xsV9DnS5VAnP?cluster=devnet) |
| Keeper `submit_evidence` (autonomous Railway keeper `HN94h9hW…`) | **PASS** | Submitted Pyth `SOL/USD = $62.0450` published `06:42:10Z` (10 s into window, slot `530375829`) | [`2cwnTCDR…`](https://explorer.solana.com/tx/2cwnTCDR2CK7Drp8FU1x1Y1ELA2bVYSZB2bUxJ9MMTubRV7NVu4N4EPq6wYHhP2bP5VTdrjgU62QA4ZH3KLaoed7?cluster=devnet) |
| Keeper `finalize` (autonomous Railway keeper `HN94h9hW…`) | **PASS** | Settled record + pm-AMM to **YES** after 60 s correction delay (slot `530376272`) | [`636y2fd4…`](https://explorer.solana.com/tx/636y2fd4D57gHjbribvs2LmcbpP66kjx4gFM8ozh6jNKz4wU3aPTgMMPanCspX3yyquSGEgVxvHdhimT5Z1YqpEA?cluster=devnet) |
| Claim winnings (`claim_winnings`) | **PASS** | Burned `4.385606 YES` + `4.891246 NO`; paid exact **`+4.385606 mUSDC`** (`407.980821 → 412.366427`, `1:1` on winning YES, `0` on losing NO) | [`65i6RJGv…`](https://explorer.solana.com/tx/65i6RJGv9Jd9WgiTSbpYeG6i35fks3xAQWAkcMKu7uQFLoRJxMrT8R17LHfsNPqgzKhJU6GMQ5aRipnK7rZgsjf6?cluster=devnet) |
| Keyless receipt verification (`RT_WALLET=/nonexistent npm run verify -- HQN61GvP…`) | **PASS** | 5/5 PASS — `VERIFIED` | Keyless CLI |
| Keyless resolve recomputation (`RT_WALLET=/nonexistent npm run market -- resolve HQN61GvP…`) | **PASS** | `record YES, pm-AMM YES, recomputed from committed rule YES — MATCH` | Keyless CLI |
| Live browser receipt check (`/receipt/HQN61GvP…`) | **PASS** | `All 8 checks pass`, outcome `YES` ([screenshot](evidence/verify/live-m1-receipt-1280.png)) | <https://resolution-trust.vercel.app/receipt/HQN61GvPuRmyKkFx7DoP1bwGQuSv3kqxBoUNupLuNyqx> |

### B. Full Void + LP Return Lifecycle — Market M2 (`PYTH/USD > $0.0418 at 2026-12-07T06:42Z`, 15 s window)

- **Market address:** [`6FobgN7BurzKHbXt7rG7ypSsZ8Ai2TNsj68tioadXmj1`](https://explorer.solana.com/address/6FobgN7BurzKHbXt7rG7ypSsZ8Ai2TNsj68tioadXmj1?cluster=devnet)
- **Live browser receipt:** <https://resolution-trust.vercel.app/receipt/6FobgN7BurzKHbXt7rG7ypSsZ8Ai2TNsj68tioadXmj1>

| Step | Result | Observed Detail | Solana Explorer Tx |
|---|---|---|---|
| Create from template (`PYTH/USD`, 5 min, 15 s window) | **PASS** | Committed `362 s` before event (slot `530374269`); no Pyth push landed in the 15 s window | [`cuKWvpS9…`](https://explorer.solana.com/tx/cuKWvpS9XEnrmfR64v6pwFpV3WTTCJAie92wajJVTX6J5wFhx1zaitNa9G2ZGqC17PpazwEh5dEVXJ642sfRy5g?cluster=devnet) |
| Deposit LP liquidity (`10 mUSDC`) | **PASS** | Bootstrapped pm-AMM at 50/50 | [`FLYQPgwT…`](https://explorer.solana.com/tx/FLYQPgwTn2enFmdQEMbTy6RWxPsDXw6CrNXBaLJEG1rpV5RFjQixdkLMzVzPmbMkE4L6CWR9ue5YyNFfGzwbV5d?cluster=devnet) |
| Keeper auto-void (`void_market` by Railway keeper `HN94h9hW…`) | **PASS** | Voided after 60 s grace period (slot `530376083`), setting `outcome = VOID` and calling `pm_amm::accrue` | [`3cB25WNG…`](https://explorer.solana.com/tx/3cB25WNGB7GDiGgin533rgHk3QqgWvGW7N1MVMExqRqM8pVyB1MdNQm9KgohscX6ZRhF42fE7fuEJRjhwe9pydgj?cluster=devnet) |
| Reclaim LP residuals (`claim_lp_residuals`) | **PASS** | Withdrew matched YES + NO pool residuals | [`dPKZ4foJ…`](https://explorer.solana.com/tx/dPKZ4foJiDVUWXnwZpGFKicgFDSfN8AQj75dG14dVYN1ieQ8QfDWGTepaN99RU5ZZwP8zGW1aXKRyLJz3XDQLwF?cluster=devnet) |
| Redeem matched pair (`redeem_pair`) | **PASS** | Returned **`9.999999` of `10.000000 mUSDC`** (`0.000001` fixed-point rounding dust) | [`38YjvJHP…`](https://explorer.solana.com/tx/38YjvJHPLSP72GupN2tJMMiDHXJ6mc3YwKJeepqpP2jRfdUmisXzAuca4PbBzyLgczSjNTk7jbapQaoEjDBDhrbu?cluster=devnet) |
| Keyless `verify` + `resolve` (`RT_WALLET=/nonexistent`) | **PASS** | `VERIFIED` and `MATCH (record VOID, pm-AMM UNRESOLVED)` | Keyless CLI |

### B2. Multi-Asset Railway Keeper End-to-End Settlements (`BTC/USD` & `ETH/USD`)

| Asset & Market | Outcome & Pyth Price | Create & Deposit Txs | Railway Keeper Submit & Finalize Txs | Keyless `verify` / `resolve` |
|---|---|---|---|---|
| **BTC/USD > `$48,197.73`** (`GHzTxT5fqeb78Tsrq6zW5qMNSaYMtSHe9cBdD8QRfJZi`, 60 s window) | **NO** (`$48,069.1784` at `06:59:06Z`, settled by `HN94h9hW…`) | [create](https://explorer.solana.com/tx/5hedKekXTsvTM1KQQpgbBJxnWstn8hX4puUq8twYXbh6ZVbGTPxFhabRyuViqcginKy6s2yLuJg1RcWV59cMguRL?cluster=devnet) · [deposit](https://explorer.solana.com/tx/3Mwt45woSXeuVHLMpaCLwLhjSujrhej6dNKfSkZ3Tgc6611YQB5Kcn2iiqzs6SEyu5qNsaUQwwH3HvAeL4MrXQwA?cluster=devnet) | [submit](https://explorer.solana.com/tx/3AozocY72GBgVA1xMDGNiKY4cVSomKYnm1KqnoFkaQ9iQ9v97hPpDAEPkgPmk4x7atDRGrirUvaVAD8PS7X7rhCc?cluster=devnet) · [finalize](https://explorer.solana.com/tx/5xsbsRpknaWFTx5XWRe8vhsQ5SgaFbqvA3QWXyrEiKgnJcdJqM5Rb4A9eKSFJSLsXww8AizbWxvTL8zioEWgUx6Z?cluster=devnet) | `VERIFIED` / `MATCH` |
| **ETH/USD > `$1,509.50`** (`HMHrgU2jRTDJUMN2ejUQMExNAHRV9pWPrQBCR7o6GcJx`, 180 s window) | **YES** (`$1,510.3551` at `09:20:27Z`, settled by `HN94h9hW…`) | [create](https://explorer.solana.com/tx/cNT3r9XWz93Ftg4PaNkCPgkNPbHFS826scVN3kwugbfZNbn44p5qj9MHRTwLSfNyMHvB9v3KDY7tzTDddJ9kjFM?cluster=devnet) · [deposit](https://explorer.solana.com/tx/3UAQ5bbZmfhfts9c3TvBPbsTvw3b5Cpy2Hm2Tj1N6yTT5EkiS7BWrDgNeyueXLwWGUj8s2idLXrpFXLwwB21mrrC?cluster=devnet) | [submit](https://explorer.solana.com/tx/56tKe6cYMyVaG3KsGMUPTP9D8iMTC7aKsKYwZY9uymWUXtsTCEiHovtpWjqxDJrhoHTcMVjw4wVZ9vAVzM3Fi7Po?cluster=devnet) · [finalize](https://explorer.solana.com/tx/5DwBoTbbRwMatGaqd2TjfnfQhPKiovqQF1uuqh7N31aeoPG8GqSkX1drbqeeFuFhz8M8qsb4ixj1du8ksP8rPzp1?cluster=devnet) | `VERIFIED` / `MATCH` |

*(Note: an earlier 60 s-window `ETH/USD` trial `CykrWMkepQnduEb6nZFHWT2PnemPtNvgTcE2fJvJ7EJX` had no devnet ETH push during that 60 s window and was auto-voided cleanly by the Railway keeper, [void tx](https://explorer.solana.com/tx/3BGNayNrT67TH9CTthSwcbgyhXFtZiWm8Z1KGK2FqwPDbW9mBgJnS6pf82z4UV2HPdJ9joDbGUyqiUms4nBzgTjn?cluster=devnet); using a 180 s window on `HMHrgU2j…` settled cleanly to YES. Final devnet `npm run stats`: `29` created, `21` settled — `13` by keeper wallets — `6` voided, `2` open, `0` mismatches, `0` receipt failures.)*

### C. Manual On-Chain Attacks (sent on devnet with `skipPreflight: true` against M1)

| Attack | Result | On-Chain Error / Effect | Solana Explorer Tx |
|---|---|---|---|
| **Claim before settlement** (`claim_winnings` while M1 open) | **REFUSED on-chain** | `AnchorError: MarketNotResolved (6001) — Market not yet resolved.` | [`4zNqhvDh…`](https://explorer.solana.com/tx/4zNqhvDhjf34Pv1U1kdBpyuE5p2gQwaGBxmxvhC9P6PtYJyD3VDagze7qDsghFqxzhsRSSgkH3a4yDEn6kvQxQV8?cluster=devnet) |
| **Wrong claim A — losing-side-only wallet** (separate keypair holding `0.500000 NO`, `0 YES` calls `claim_winnings` on YES-settled market) | **ZERO PAYOUT** | pm-AMM burned the `0.500000` worthless NO shares and paid **`0.000000 mUSDC`** (`0.000000 → 0.000000`) | [`5EVFgosR…`](https://explorer.solana.com/tx/5EVFgosRKBeCtKvSgLqWoHMhA3aAWf4JTiUzATHttvitjMZiazLiEz6qS6kdPzpSNVwpq4hv8BvsYPiEbcGjuZMZ?cluster=devnet) |
| **Wrong claim B — swapped mint accounts** (passing `user_no` ATA in `user_yes` slot and vice versa) | **REFUSED on-chain** | `AnchorError: ConstraintRaw (2003)` on `user_yes` | [`52db4FNa…`](https://explorer.solana.com/tx/52db4FNaC6wJg7pbQjYUut6GWcMyioM5CoWao5Pa6EsmEQvfKmCDps9hZNBbSR9ofhCNvP6y9ige4B5iKJTvfPhV?cluster=devnet) |
| **Double claim A — immediate retry after claiming** (closed token account) | **REFUSED on-chain** | `AnchorError: AccountNotInitialized (3012)` on `user_yes`; `mUSDC` unchanged (`412.366427 → 412.366427`) | [`4auKXRzc…`](https://explorer.solana.com/tx/4auKXRzcLTEudrV14X3PEA13B2QxGkPLKB78uP5vBVkBsswAws6vEWmoWswdQto2nifJ8maKBD67y8iypE5RaAye?cluster=devnet) |
| **Double claim B — retry after re-initializing empty ATAs** (both `user_yes` and `user_no` exist with `0` balance) | **REFUSED on-chain** | `AnchorError: InsufficientBalance (6006) — Insufficient user token balance.`; `mUSDC` unchanged (`422.366426 → 422.366426`) | [`3HGTas5Z…`](https://explorer.solana.com/tx/3HGTas5ZTd5dxyDKERmpVekrDDUWSJt85Hi8gc9YiDho7q3ws2nphWQ1fxxnEVmwgRcRhNNMx8A1unZVS8eV5jV9?cluster=devnet) |
| **Creator direct pm-AMM override** (`npm run attack -- override`) | **REFUSED on-chain** | `AnchorError: Unauthorized (6008)` | [`7tGGjAri…`](https://explorer.solana.com/tx/7tGGjAriKiFDJSkexXcVdnsu2oFTupyqtESJ7pzKR6gkxwXdZfxBau1RGDXu9EJwbgtbsutZjWneFk9et2hHffw?cluster=devnet) |
| **Edit committed rules** (`npm run attack -- update-rules`) | **REFUSED on-chain** | `AnchorError: InstructionFallbackNotFound (101)` | [`4EDBvW1M…`](https://explorer.solana.com/tx/4EDBvW1MfHLDhEhMNTPSjcSr4ZDAmWdv68YNdSqGCtv6XDA2mLfXsNuioJ6eTTy4Jsgmrd264uQLjNJq2QKdJJrh?cluster=devnet) |

### D. Multi-Asset Railway Keeper Settlements (`BTC/USD` & `ETH/USD`)

| Feed | Market | Outcome (Railway keeper `HN94h9hW…`) | Create / Deposit | SubmitEvidence | Finalize | Keyless `verify` / `resolve` |
|---|---|---|---|---|---|---|
| **BTC/USD** | [`GHzTxT5f…`](https://resolution-trust.vercel.app/receipt/GHzTxT5fqeb78Tsrq6zW5qMNSaYMtSHe9cBdD8QRfJZi) (`>$48197.73`, 60 s window) | **NO** (`$48069.1784` at `06:59:06Z`) | [`5hedKekX…`](https://explorer.solana.com/tx/5hedKekXTsvTM1KQQpgbBJxnWstn8hX4puUq8twYXbh6ZVbGTPxFhabRyuViqcginKy6s2yLuJg1RcWV59cMguRL?cluster=devnet) / [`3Mwt45wo…`](https://explorer.solana.com/tx/3Mwt45woSXeuVHLMpaCLwLhjSujrhej6dNKfSkZ3Tgc6611YQB5Kcn2iiqzs6SEyu5qNsaUQwwH3HvAeL4MrXQwA?cluster=devnet) | [`3AozocY7…`](https://explorer.solana.com/tx/3AozocY72GBgVA1xMDGNiKY4cVSomKYnm1KqnoFkaQ9iQ9v97hPpDAEPkgPmk4x7atDRGrirUvaVAD8PS7X7rhCc?cluster=devnet) | [`5xsbsRpk…`](https://explorer.solana.com/tx/5xsbsRpknaWFTx5XWRe8vhsQ5SgaFbqvA3QWXyrEiKgnJcdJqM5Rb4A9eKSFJSLsXww8AizbWxvTL8zioEWgUx6Z?cluster=devnet) | `VERIFIED` / `MATCH` |
| **ETH/USD** | [`HMHrgU2j…`](https://resolution-trust.vercel.app/receipt/HMHrgU2jRTDJUMN2ejUQMExNAHRV9pWPrQBCR7o6GcJx) (`>$1509.50`, 180 s window) | **YES** (`$1510.3551` at `09:20:27Z`) | [`cNT3r9XW…`](https://explorer.solana.com/tx/cNT3r9XWz93Ftg4PaNkCPgkNPbHFS826scVN3kwugbfZNbn44p5qj9MHRTwLSfNyMHvB9v3KDY7tzTDddJ9kjFM?cluster=devnet) / [`3UAQ5bbZ…`](https://explorer.solana.com/tx/3UAQ5bbZmfhfts9c3TvBPbsTvw3b5Cpy2Hm2Tj1N6yTT5EkiS7BWrDgNeyueXLwWGUj8s2idLXrpFXLwwB21mrrC?cluster=devnet) | [`56tKe6cY…`](https://explorer.solana.com/tx/56tKe6cYMyVaG3KsGMUPTP9D8iMTC7aKsKYwZY9uymWUXtsTCEiHovtpWjqxDJrhoHTcMVjw4wVZ9vAVzM3Fi7Po?cluster=devnet) | [`5DwBoTbb…`](https://explorer.solana.com/tx/5DwBoTbbRwMatGaqd2TjfnfQhPKiovqQF1uuqh7N31aeoPG8GqSkX1drbqeeFuFhz8M8qsb4ixj1du8ksP8rPzp1?cluster=devnet) | `VERIFIED` / `MATCH` |

*(An earlier `60 s`-window `ETH/USD` market [`CykrWMke…`](https://resolution-trust.vercel.app/receipt/CykrWMkepQnduEb6nZFHWT2PnemPtNvgTcE2fJvJ7EJX) saw no devnet ETH push during that 60 s window and was auto-voided by the Railway keeper, [`3BGNayNr…`](https://explorer.solana.com/tx/3BGNayNrT67TH9CTthSwcbgyhXFtZiWm8Z1KGK2FqwPDbW9mBgJnS6pf82z4UV2HPdJ9joDbGUyqiUms4nBzgTjn?cluster=devnet), `VERIFIED` / `MATCH`; the subsequent `180 s`-window market `HMHrgU2j…` settled cleanly to YES.)*

---

## 3. Browser Pass Against Live URL (`https://resolution-trust.vercel.app/`)

Executed with headless Chromium (`playwright-core`) directly against the production Vercel deployment at both **`1280×800`** and **`390×844`** (`2x` DPR):

- **No-wallet path:** Clicking **"Try without a wallet"** on `/` navigated directly to `/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr` and displayed **`All 8 checks pass. Recomputed straight from Solana devnet accounts — nothing here comes from our servers.`**
- **OG / link preview endpoint (`/api/preview?id=D1s6Mbed…`):** `HTTP 200 (text/html; charset=utf-8)`, `og:title=true`, `og:image=true`.
- **Console errors:** `0` across all routes and both viewports.
- **Uncaught page errors:** `0` across all routes and both viewports.
- **Failed network requests (`>= 400`):** `0` across all routes and both viewports.
- **Horizontal overflow (`scrollWidth > innerWidth`):** `0` across all routes at `390px` and `1280px`.
- **Link audit (`22` sampled unique links of `71` collected):**
  - All `20/20` internal routes on `https://resolution-trust.vercel.app/` returned `HTTP 200`.
  - `https://faucet.solana.com/` returned `HTTP 200`.
  - `https://explorer.solana.com/address/HQN61GvP…?cluster=devnet` returned `HTTP 429` to automated `fetch` (Solana Explorer CDN rate-limits headless HTTP probes; valid Explorer URL in a real browser).

### Route-by-Route Live Matrix & Screenshots (`docs/evidence/verify/`)

| Route | `1280px` | `390px` | Verified Content | Screenshots |
|---|---|---|---|---|
| `/` | **PASS** | **PASS** | Hero, `VERIFIED · NO` folio, 4-stage stepper, `68 of 103` bench card, live devnet counters, market register | [1280](evidence/verify/live-home-1280.png) · [390](evidence/verify/live-home-390.png) |
| `/create` | **PASS** | **PASS** | Live Pyth SOL/USD quote, 6-asset template selector, 64-hex `#rules-hash` seal preview | [1280](evidence/verify/live-create-1280.png) · [390](evidence/verify/live-create-390.png) |
| `/market/HQN61GvP…` | **PASS** | **PASS** | Share link, live pm-AMM implied probability (`48.2%` after trades), buy/sell/faucet UI, red `#void-trade-warning`, Resolution Profile | [1280](evidence/verify/live-market-1280.png) · [390](evidence/verify/live-market-390.png) |
| `/receipt/D1s6Mbed…` | **PASS** | **PASS** | `VERIFIED · NO` stamp, `All 8 checks pass`, 8-row check ledger, Resolution Profile, CLI commands | [1280](evidence/verify/live-receipt-1280.png) · [390](evidence/verify/live-receipt-390.png) |
| `/receipt/8nNKEcRu…` | **PASS** | **PASS** | `VOIDED · MATCH` stamp, `All 6 checks pass`, `Terminal outcome: VOID (slot 53019458…)` *(note: initial audit script checked for substring `"Voided on-chain"`, re-verified directly against rendered DOM text)* | Verified in DOM pass |
| `/receipt/HQN61GvP…` | **PASS** | n/a | Newly created + keeper-settled M1 receipt: `All 8 checks pass`, outcome `YES` | [1280](evidence/verify/live-m1-receipt-1280.png) |
| `/status` | **PASS** | **PASS** | Live devnet counters, `Upgrade authority frozen` + `FROZEN · NONE` stamp, ECG heartbeat chronometer, 6 Pyth devnet feeds | [1280](evidence/verify/live-status-1280.png) · [390](evidence/verify/live-status-390.png) |
| `/bench` | **PASS** | **PASS** | `68 / 10 / 18 / 3 / 4` tiles, provenance callout, 103-row attack table (4 misses + 3 watcher rows first) | [1280](evidence/verify/live-bench-1280.png) · [390](evidence/verify/live-bench-390.png) |
| `/check?id=OAIAGI-29` | **PASS** | **PASS** | Live Jupiter/Kalshi Resolution Profile, `AUC 0.54` wording warning, red `Kalshi: not validated` banner | [1280](evidence/verify/live-check-1280.png) · [390](evidence/verify/live-check-390.png) |

---

## 4. Every Failure, Friction, or Limit Observed (Fixed or Logged in `LIMITS.md`)

1. **Third-party pm-AMM mUSDC faucet hit its 24h cap** (`{"error":"The faucet hit its daily cap — try again in 12 h"}`) during fresh-clone `npm run e2e`.
   - **Action taken:** `web/e2e/run.ts` automatically fell back to transferring 20 real devnet mUSDC from the builder wallet (logged transparently in output), and the third-party faucet cap is documented in `LIMITS.md` §4 & §8 alongside the no-funds verification path.
2. **Transitive `commander@15.0.0` `EBADENGINE` warning** during `npm ci` on Node `v20.20.2` (prefers `>=22.12.0`).
   - **Action taken:** Zero runtime impact (all 7 fresh-clone checks exited 0); recorded in `LIMITS.md` §8.
3. **Solana Explorer returned `HTTP 429`** to automated `fetch` during the link audit.
   - **Action taken:** Confirmed CDN rate-limiting on non-browser probes rather than broken links; all 20 internal Vercel routes and `faucet.solana.com` returned `HTTP 200`.
4. **Initial Playwright audit script assertion mismatch on `/receipt/8nNKEcRu…`:** Script looked for `"Voided on-chain"` whereas the Archival Folio receipt renders `"VOIDED · MATCH"`, `"All 6 checks pass"`, and `"Terminal outcome: VOID"`. Re-verified directly in Playwright; page itself had zero bugs.
5. **Devnet Pyth feed cadences (`JUP/USD`, `PYTH/USD`; `XAU/USD` settled end-to-end):** `PYTH/USD` was ~35 minutes stale on devnet (`2119s` old), which intentionally exercised our void path on M2. `XAU/USD` (`2uPQGpm8…`) pushes every ~35–38 s while gold markets are open (verified across 25 devnet pushes on `2026-12-08 UTC` and settled end-to-end via the Railway keeper on `BnKzrA4c…`, see §5 below) and pauses during commodity market weekend closures; earlier observations of ~30–45 min were during closure or devnet feed pauses. Remaining slow/wired feeds (`JUP/USD`, `PYTH/USD`) are disclosed in `LIMITS.md` §6 and warned live in `/create` and `/status`.
6. **Single-side void limitation (unchanged, third-party `pm_amm`):** On M2 (`6FobgN7B…`), LP matched liquidity returned `9.999999 / 10.000000 mUSDC` (`0.000001` rounding dust). Single-side YES/NO holders on a voided market still cannot unilaterally refund without pairing — disclosed in `LIMITS.md` §6–§7, `README.md`, and `#void-trade-warning` on `/market`.

---

## 5. XAU/USD (Gold) End-to-End Settlement Run (`2026-12-08 UTC`)

- **Feed account checked:** `2uPQGpm8X4ZkxMHxrAW1QuhXcse1AHEgPih6Xp9NuEWW` (`XAU/USD`, feed ID `765d2ba906dbc32ca17cc11f5310a89e9ee1f6420508c63861f2f8ba4ee34bb2`).
- **Feed age before creation:** `13s` at pre-check (`2026-12-08T04:32:46Z`, ~35–38 s cadence across 25 consecutive devnet pushes during live gold trading hours), `9s` at market creation (`2026-12-08T04:33:20Z`, spot `$3775.700`).
- **Market created:** `BnKzrA4cAfFzYb1MfBz8pT3ABY9yoUWZZR5Yod3DHKz8` (`XAU/USD > $3775.70 at 2026-12-08T04:40Z`), `300s` settlement window (~8–9 push intervals at 35 s cadence), `10 mUSDC` initial LP deposit.
  - Create tx: [`4ngXab7KprY5CMx7nGW2SvAPutUxUMCQ156KByNZjHSTP1czqS3EoQbprAdqpX5SAA8fjquQnFR7QanvEa1o53GK`](https://explorer.solana.com/tx/4ngXab7KprY5CMx7nGW2SvAPutUxUMCQ156KByNZjHSTP1czqS3EoQbprAdqpX5SAA8fjquQnFR7QanvEa1o53GK?cluster=devnet) (`2026-12-08T04:33:20Z`)
  - Deposit tx: [`2mBDvKdHzn5r7j9AkQieEP9UCV2bEMMi2n3yHDjAM32PfHXM2mPPfu4jaA8eFnP3Z25ViAq32HyjsY7yNzTAj7gt`](https://explorer.solana.com/tx/2mBDvKdHzn5r7j9AkQieEP9UCV2bEMMi2n3yHDjAM32PfHXM2mPPfu4jaA8eFnP3Z25ViAq32HyjsY7yNzTAj7gt?cluster=devnet)
- **Railway keeper status:** Online and watching (wallet `HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6`, balance `0.499845 SOL`).
- **Autonomous keeper settlement:**
  - Submit evidence tx: [`5T9weS1WTEx7LWbouPoTRyzZw4MVFcMk4V13DfTbPjX6XkDx8z51kgd67EL5eMDAQ2nxosbqEQSL1GLEs4ceikWJ`](https://explorer.solana.com/tx/5T9weS1WTEx7LWbouPoTRyzZw4MVFcMk4V13DfTbPjX6XkDx8z51kgd67EL5eMDAQ2nxosbqEQSL1GLEs4ceikWJ?cluster=devnet) (`2026-12-08T04:40:22Z`, Pyth price `$3778.625` published `2026-12-08T04:40:17Z`, `+17s` into window, `YES`)
  - Finalize tx: [`3WgwqbsuoLxRZzF1fcPYcXq1bTX1ZLk8S7kigzcudo2An5rkoDjqtqQxkWXnj8C45yHDGcoNaxDdxVr9RixeGNWs`](https://explorer.solana.com/tx/3WgwqbsuoLxRZzF1fcPYcXq1bTX1ZLk8S7kigzcudo2An5rkoDjqtqQxkWXnj8C45yHDGcoNaxDdxVr9RixeGNWs?cluster=devnet) (`2026-12-08T04:46:10Z`, slot `530706948`)
- **Keyless recomputation:**
  - `RT_WALLET=/nonexistent npm run verify -- BnKzrA4cAfFzYb1MfBz8pT3ABY9yoUWZZR5Yod3DHKz8` → `VERIFIED` (all 5 checks PASS)
  - `RT_WALLET=/nonexistent npm run market -- resolve BnKzrA4cAfFzYb1MfBz8pT3ABY9yoUWZZR5Yod3DHKz8` → `outcome record YES, pm-AMM YES, recomputed from committed rule YES` → `MATCH`
  - `RT_WALLET=/nonexistent npm run quote -- BnKzrA4cAfFzYb1MfBz8pT3ABY9yoUWZZR5Yod3DHKz8` → `settled YES: YES pays 1 mUSDC, NO pays 0 mUSDC (trading closed)`
- **Bug caught & fixed during live verification:** Checking `GET /api/receipt/BnKzrA4c…` live surfaced a typo in the hardcoded `XAU/USD` push address inside `api/receipt.ts` (`sources-hash` failed while CLI `verify` passed); fixed to match `src/constants.ts` (`2uPQGpm8X4ZkxMHxrAW1QuhXcse1AHEgPih6Xp9NuEWW`) and covered with a parity test across all 6 configured `PYTH_FEEDS`.

---

## 6. Checks That Require You (Cannot Be Automated)

The following items were **not** run because they require a real human/device outside headless tooling:

1. **Real Solflare pass on a mobile phone (iOS / Android):**
   - Open <https://resolution-trust.vercel.app/> inside the Solflare mobile in-app browser (or mobile Safari/Chrome connected to Solflare on Solana **Devnet**).
   - Connect Solflare, create a short-window `SOL/USD` market on `/create`, place a buy + sell on `/market/<addr>`, wait for the Railway keeper (`HN94h9hW…`) to settle, click **Claim winnings**, and open `/receipt/<addr>`.
   - Save screenshots + transaction signatures (e.g., in `docs/results/m4/solflare-mobile-pass.md`).
2. **Real trader feedback sessions (`docs/user-check.md`):**
   - Currently **`0`** real trader sessions are recorded. Have 2–3 real prediction-market traders try the live URL (no guidance) and record their verbatim answers to the protocol questions in `docs/user-check.md`.
3. **Narrated demo video:**
   - An automated UI walkthrough recording exists at `docs/evidence/ui/archival-folio-walkthrough.webm`; if you want a narrated demo video linked in `README.md`, record/upload it and share the URL.
4. **Items marked `not claimed` in `JUDGES.md`:**
   - Claim 4 (`npm run markets -- --live` CLI; browser `/check` covers live open-market inspection instead).
   - Claim 12 on-chain mismatch flag (off-chain mismatch flagging is `verified` via `npm test` + `npm run bench` `O01`–`O05`, `V09`; on-chain flag is M5 / not claimed).
   - Claim 15 ("Every attack has a fix" is `not claimed` because 4 attacks are genuinely `MISSED` and 3 require a watcher in `docs/bench.md`).
