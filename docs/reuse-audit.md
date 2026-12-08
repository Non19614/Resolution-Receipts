# Code Origin & Reuse Audit

**Audit date:** 7 Dec 2026  
**Scope:** All source code, program code, attack bench, keeper service, web UI, tests, binaries, fonts, icons, and datasets in this repository.

> All program, bench, keeper and UI code in this repo was written during the hackathon. No third-party project code was copied. Third-party libraries, fonts, binaries and datasets are listed below.

---

## 1. Original Code Written During This Hackathon

| Directory | Purpose | Authorship |
|---|---|---|
| `programs/resolution_trust/` | Anchor/Rust Solana program (`create_market`, `submit_evidence`, `finalize`, `resolve`, `void_market`, `anchor_score`, `rule.rs` Pyth decoder & bounds) | Written from scratch during this hackathon |
| `src/` | Shared TypeScript rules engine, Pyth decoder, receipt recomputation, keeper decision engine, pm-AMM accrued-reserve math, CLI commands | Written from scratch during this hackathon |
| `bench/` | Offline 13-class / 103-variant LiteSVM settlement attack bench (`bench/run.ts`, `bench/vm.ts`, `bench/attacks.ts`) | Written from scratch during this hackathon |
| `web/` | Vanilla TypeScript + CSS SPA (zero UI framework), Wallet Standard connector, Archival Folio design system (`web/src/`), Playwright e2e (`web/e2e/run.ts`) | Written from scratch during this hackathon (except 2 CSS primitives declared in §2) |
| `api/` | Zero-dependency Vercel OG link-preview endpoint (`api/preview.ts`) | Written from scratch during this hackathon |
| `deploy/` | Always-on Railway keeper runner (`Dockerfile`, `railway.json`, `deploy/run-keeper.sh`) | Written from scratch during this hackathon |
| `test/` | 76 TypeScript tests + 13 Rust unit tests (8 Dec 2026) | Written from scratch during this hackathon |

---

## 2. Declared Reuse From the Author's Own Repository

With the repository owner's explicit approval, two CSS animation/styling primitives in `web/src/style.css` were reused from the author's own personal hackathon project (`closed-door`, authored by `Emmanuel Olagbemisoye`, `private: true`):

1. Double-bordered CSS rubber-stamp treatment (`.stamp` with `border: 4px double`, radial ink-mask texture, `mix-blend-mode`, and `rt-thump` spring keyframe).
2. Horizontal `clip-path: inset(0 100% 0 0)` `rt-line-in` reveal keyframe used for rule-hash wipes and staggered receipt check rows.

No source code, copy, icons, images, or names were copied from any third-party hackathon project (see [docs/design-research.md](design-research.md) for the read-only visual research audit).

---

## 3. Third-Party Open-Source Libraries, Fonts, Icons, Binaries & Datasets

| Dependency / Asset | License | Role in Repository |
|---|---|---|
| **PREDICT pm-AMM & `@pm-amm/sdk`** (<https://github.com/sparkfun-labs/pm-amm>) | MIT | On-chain AMM CPI target (`GV1FMGHR…`), TypeScript SDK, and devnet-dumped `bench/fixtures/pm_amm.so` (SHA-256 pinned in `bench/fixtures/README.md`) |
| **Metaplex Token Metadata** (`bench/fixtures/mpl_token_metadata.so`) | Open source (Metaplex / Apache-2.0) | Devnet-dumped binary required by `pm_amm::initialize_market` CPI inside offline LiteSVM |
| **Pyth Network `PriceUpdateV2`** (`rec5EKMG…`) | Open specification | On-chain push accounts read directly by Rust and TypeScript decoders (no vendor SDK copied) |
| **Newsreader**, **DM Sans**, **IBM Plex Mono** | SIL Open Font License 1.1 | Typography loaded via Google Fonts in `web/index.html` |
| **Tabler Icons** (<https://tabler.io/icons>) | MIT | Inline SVG icon paths in `web/src/ui.ts` |
| **LiteSVM** (`litesvm`) | MIT / Apache-2.0 | Local Solana VM for `npm run bench` |
| **Wallet Standard** (`@wallet-standard/*`, `@solana/wallet-standard-features`) | Apache-2.0 | Browser wallet discovery & signing interface for Solflare |
| **Core toolchain & runtime packages** (`@anchor-lang/core`, `@solana/web3.js`, `@solana/spl-token`, `@noble/hashes`, `buffer`, `vite`, `tsx`, `typescript`, `playwright-core`) | MIT / Apache-2.0 | Standard npm dependencies listed in `package.json` |
| **External market APIs & aggregate summaries** | Live runtime reads + aggregate summary constants only | Live read-only `/check` queries Jupiter Prediction API for Polymarket markets without storing responses in git; raw third-party API snapshots were removed from the public repo per API terms, and one external venue was excluded because its API terms restrict storing and sharing data |
