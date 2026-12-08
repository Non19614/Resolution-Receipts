# On-Chain Settlement Reliability (`docs/reliability.md`)

**Snapshot date:** `2026-12-08 UTC` — queried directly from Solana devnet (`40` markets created, `31` settled, `6` voided, `3` open, `0` mismatches, `0` receipt failures).

## Key latency facts (from on-chain `settle_slot` block times)

- **On-chain minimum finalization delay:** `earliest-wins` markets cannot be finalized until `end_ts + window_secs + 60s` (`FINALIZE_DELAY_SECS = 60`). Legacy markets (`v1`) resolved immediately inside the window (hence negative deltas relative to window end).
- **Railway keeper (`HN94h9hW…`) settlement latency across all 22 settled markets:** min `+60s`, median `+61s`, max `+71s` after window end — i.e., **`0s` to `+11s` after the earliest legal finalization second** (`+60s`).
- **Void summary (`6` total):** **1 deliberate test** (`6FobgN7B…`), **4 pre-Railway / local-dev failures** from 5 Dec before the Railway keeper and `300 s` default window existed (`9Nnv4H2o…`, `2SLQSugh…`, `8nNKEcRu…`, `Eo4RzHWs…`), and **1 post-Railway feed-cadence miss** on a `60 s` `ETH/USD` window (`CykrWMke…`). Every market with `>= 180 s` window while the Railway keeper was online settled `YES`/`NO` on time (`22` Railway settlements across `SOL/USD`, `BTC/USD`, `ETH/USD`, and `XAU/USD`).

---

## Classification of all 6 voided markets (deliberate test vs. failure)

| Market | Feed & window | Voided by | Window end → void | Classification & evidence |
|---|---|---|---|---|
| [`9Nnv4H2o…`](https://resolution-trust.vercel.app/receipt/9Nnv4H2oWEWRQPKtVhmXhddy4VHm1jTSJhC4oxBxV6jJ) | `SOL/USD` (120s, legacy) | `HN94h9hW…` ([`3fvNNse6…`](https://explorer.solana.com/tx/3fvNNse6gky7oinnBWtq4KNZWVeiURBzZbgs9eEZiqJqX5QbDytP6dfkMkwyfeYadvSr7Uuvrx1TvwKwH6SzHrYh?cluster=devnet)) | `+110404s (30.7h)` | **Failure (pre-keeper M1):** created 5 Dec before any keeper existed; later used for `legacy-stuck` test (`docs/attacks.md` G1), then auto-voided on boot by Railway keeper on 6 Dec (`3fvNNse6…`). |
| [`2SLQSugh…`](https://resolution-trust.vercel.app/receipt/2SLQSughuMmDMXmvrsL5ogczJ7WcMWgr7fEkn7biExMi) | `SOL/USD` (120s, legacy) | `HN94h9hW…` ([`2H4ddtyp…`](https://explorer.solana.com/tx/2H4ddtypKcSG9kMLNcsBqDUJaMpNoTjXbvPg8x8rJApU11ZF32NBeXZ68oSJFbphWWBn5CgB5oGRoAvoLKVJBjJb?cluster=devnet)) | `+109743s (30.5h)` | **Failure (pre-keeper M1):** created 5 Dec before any keeper existed (`docs/decisions.md`); auto-voided on boot by Railway keeper on 6 Dec (`2H4ddtyp…`). |
| [`8nNKEcRu…`](https://resolution-trust.vercel.app/receipt/8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ) | `SOL/USD` (120s, earliest-wins) | `GM432sJm…` ([`3rpG2utA…`](https://explorer.solana.com/tx/3rpG2utAa6PfevFYN2Tcf3sD88w9hoMV36uwrthF47Bwpou8nPsDqZY4Sq9waAoqyDUiYkhfPk5tc36EYFhoLcB8?cluster=devnet)) | `+84660s (23.5h)` | **Failure → void proof:** missed 120 s window during local dev keeper RPC/push hiccup (`docs/decisions.md`), motivating `void_market`; voided by builder on 6 Dec (`3rpG2utA…`), returning `9.999999 / 10.000000 mUSDC` (`docs/results/m4/void-demo.txt`). |
| [`Eo4RzHWs…`](https://resolution-trust.vercel.app/receipt/Eo4RzHWs55WhdFKdr2WqPbH4eFVXPRKrLKi7FZahxatL) | `SOL/USD` (120s, earliest-wins) | `HN94h9hW…` ([`4EUSdxKF…`](https://explorer.solana.com/tx/4EUSdxKFJ8VmKdXEZ8ZwhJhWg8yRm5Hh8LSrSQMnfvjti79uf4nmLhALgKMbBkVrFuL5CMWRMNzcYE7kuiJzwTRK?cluster=devnet)) | `+95702s (26.6h)` | **Failure (pre-Railway local e2e):** e2e throwaway market (`8b4HhBCo…`) missed 120 s window during local dev keeper hiccup (`docs/decisions.md`); auto-voided on boot by Railway keeper on 6 Dec (`4EUSdxKF…`). |
| [`6FobgN7B…`](https://resolution-trust.vercel.app/receipt/6FobgN7BurzKHbXt7rG7ypSsZ8Ai2TNsj68tioadXmj1) | `PYTH/USD` (15s, earliest-wins) | `HN94h9hW…` ([`3cB25WNG…`](https://explorer.solana.com/tx/3cB25WNGB7GDiGgin533rgHk3QqgWvGW7N1MVMExqRqM8pVyB1MdNQm9KgohscX6ZRhF42fE7fuEJRjhwe9pydgj?cluster=devnet)) | `+60s` | **Deliberate test:** `PYTH/USD` intentionally created with a `15 s` window (`docs/verification-report.md` §2 M2) to verify Railway auto-void (`+60 s`, `3cB25WNG…`) and LP return (`9.999999 / 10.000000 mUSDC`). |
| [`CykrWMke…`](https://resolution-trust.vercel.app/receipt/CykrWMkepQnduEb6nZFHWT2PnemPtNvgTcE2fJvJ7EJX) | `ETH/USD` (60s, earliest-wins) | `HN94h9hW…` ([`3BGNayNr…`](https://explorer.solana.com/tx/3BGNayNrT67TH9CTthSwcbgyhXFtZiWm8Z1KGK2FqwPDbW9mBgJnS6pf82z4UV2HPdJ9joDbGUyqiUms4nBzgTjn?cluster=devnet)) | `+62s` | **Failure (window too short for ETH devnet push):** `ETH/USD` created with a `60 s` window; no devnet ETH push arrived in those 60 s, so Railway keeper auto-voided on schedule (`+62 s`, `3BGNayNr…`, `docs/verification-report.md`). Next `180 s` ETH market (`HMHrgU2j…`) settled `YES` (`+62 s`). |

---

## Every market on Solana devnet (`40` markets, chronological)

*Time from window end = `settle_block_time - (end_ts + window_secs)`. Negative values on legacy (`v1`) markets reflect immediate in-window settlement; `+60s` is the exact on-chain minimum for `earliest-wins` (`v2`) markets.*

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
