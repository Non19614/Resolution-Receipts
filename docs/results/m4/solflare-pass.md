# Real Solflare Browser Pass on Hosted Vercel App (6 Dec 2026)

Full end-to-end flow signed with the real **Solflare** browser extension on **https://resolution-trust.vercel.app/** (Solana devnet), settled automatically by the remote **Railway** keeper (`HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6`), and verified keyless from the CLI.

- **Hosted app URL:** <https://resolution-trust.vercel.app/>
- **Live receipt URL:** <https://resolution-trust.vercel.app/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr>
- **Market address:** `D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr`
- **Question / rule:** `SOL/USD > $61.79 at 2026-12-06T23:16Z` (300 s window, earliest in-window Pyth update wins, 60 s finalize delay)
- **Creator (real Solflare wallet):** `EvwEEKgCE6VTohrBnGgB3PWw32LqsQ8FXXjCT1S5TrN`
- **Rules hash (committed 691 s before event):** `0da36a61965d9f713fce031c5c83c7c4417ea67854b604ee006338db7bab3cb6`
- **Sources hash:** `e7ca2064bf2d86084350a50a1077119283fd7d2d0e09e30571aa88c204ebeee4`

## On-chain transactions (Solana devnet)

| Step | Signer | Slot | Transaction |
|---|---|---|---|
| `create_market` + pm-AMM `initialize_market` | Solflare (`EvwEEKgC…`) | `530261570` | [`3i2kNQaw…`](https://explorer.solana.com/tx/3i2kNQawHfxsCu4YeZSrSNTGk1tssS4sYdg2d4Yv6TEjdXvH48ZWJobtBwDTq2sgfPrC72kbcSuj51btRjqEsRaB?cluster=devnet) |
| pm-AMM `deposit_liquidity` | Solflare (`EvwEEKgC…`) | `530261611` | [`25JFmypu…`](https://explorer.solana.com/tx/25JFmypuPPaunELYS5DCqcukefThzkuYNKSCc5xVcjPCTx6GoW5CVFUk5guKFFypt1EgKcTiozGJgttTfvpctcZH?cluster=devnet) |
| `submit_evidence` (Pyth `60.9116`, `23:17:01Z`) | Railway keeper (`HN94h9hW…`) | — | [`5BWa3AoD…`](https://explorer.solana.com/tx/5BWa3AoD7qGsm8N5FkNyKymKsHp5akLHF18iVEB4UjGzYYF6kY2YnPy36oCQitpViDbyeCW75hCzMtVqvnN46nXP?cluster=devnet) |
| `finalize` + pm-AMM `resolve_market` (`NO`) | Railway keeper (`HN94h9hW…`) | `530265952` | [`2L1cFe1e…`](https://explorer.solana.com/tx/2L1cFe1eU2PsaGXmtxMJbywRN3dvH2ahGGmyrz9V5tpKqWj6dxqsFp82E58SkxGSSRLSdjRBEWBPYskTiXXo8GPr?cluster=devnet) |

## Keyless verification (run with `RT_WALLET=/nonexistent`)

- `npm run verify -- D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr` → **`VERIFIED`** (purely from on-chain parameters; also surfaced and fixed a CLI bug where browser-created markets lacked a local `docs/markets/<addr>.json` file).
- `npm run market -- resolve D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr` → **`record NO, pm-AMM NO, recomputed from committed rule NO → MATCH`**.

## Honest scope note

- No pm-AMM `swap` trade was submitted on `D1s6Mbed…` before its `23:16:00Z` close (only `create_market`, `deposit_liquidity`, `submit_evidence`, and `finalize`). Browser pm-AMM `swap` was observed in `npm run e2e` (`docs/results/m4/e2e.txt`, YES `50.0%` → `55.9%`, using mock Solflare via Wallet Standard).
