# Resolution Receipts — Design System (Direction 2: Archival Folio)

This document defines the original **Archival Folio** design system for Resolution Receipts (`web/src/`): a printed settlement folio on warm limestone paper by default, paired with a low-glare carbon verification room in dark mode.

## Provenance, Open-Source Licenses & Declared Reuse

- **Design research:** Synthesized from read-only visual research across four hackathon projects (`closed-door`, `veto`, `accord`, `oathline`), documented in [docs/design-research.md](design-research.md). Zero code, text, images, icons, or names were copied from third-party projects (`veto`, `accord`, `oathline`).
- **Explicitly declared reuse from the author's own repository (`closed-door`, `Emmanuel Olagbemisoye`):**
  1. The double-bordered CSS rubber-stamp treatment (`border: 4px double`, radial ink-mask texture, `mix-blend-mode`, and `rt-thump` spring keyframe) used for `VERIFIED` / `SEALED` / `VOID` folio stamps.
  2. The horizontal `clip-path: inset(0 100% 0 0)` `rt-line-in` reveal keyframe used for sequential receipt verification rows and SHA-256 rule-hash wipes.
- **Open-licensed fonts (loaded via Google Fonts, system fallbacks built in):**
  - **Newsreader** — SIL Open Font License 1.1 (OFL-1.1)
  - **DM Sans** — SIL Open Font License 1.1 (OFL-1.1)
  - **IBM Plex Mono** — SIL Open Font License 1.1 (OFL-1.1)
- **Open-licensed icon set:**
  - **Tabler Icons** — MIT License (inline 1.6px-stroke SVG paths in `web/src/ui.ts`, zero runtime bundle bloat).

---

## 1. Color Tokens (`--rt-*`)

Warm limestone paper is the default (`:root`, `color-scheme: light`); carbon dark mode activates via `:root[data-theme="dark"]` and persists in `localStorage` (`rt:theme`) with zero first-paint flash. All body/secondary combinations meet WCAG AA (`>= 4.5:1`).

| Token | Light (Archival Paper, Default) | Dark (Carbon Room) | Semantic Role |
|---|---|---|---|
| `--rt-ground` | `#f6f3ec` | `#0d0e0c` | Page canvas (with faint 28px laid-paper chain lines) |
| `--rt-sheet` | `#fffdf8` | `#151714` | Primary folio sheet & ledger surface |
| `--rt-tile` | `#eeeae0` | `#1e211d` | Nested tiles, hash blocks, secondary chips |
| `--rt-control` | `#e7e2d6` | `#272b26` | Secondary buttons & interactive controls |
| `--rt-control-hover` | `#dcd6c7` | `#323730` | Control hover state |
| `--rt-rule` | `#d4cec0` | `#2b2e28` | 1px table & section hairlines |
| `--rt-rule-strong` | `#161614` | `#52574d` | 1.5px folio borders, double-rule masthead, dashed tear-lines |
| `--rt-ink` | `#161614` | `#eeebe2` | Primary headings, body copy, ink borders |
| `--rt-muted` | `#525048` | `#ada99f` | Secondary prose, descriptions |
| `--rt-dim` | `#6c685f` | `#807c73` | Captions, table headers, serial metadata |
| `--rt-brand` | `#0f5c52` | `#4fd1b5` | Primary action fill (light) / accent & italic emphasis |
| `--rt-brand-hover` | `#0b4840` | `#6ae0c7` | Primary action hover |
| `--rt-brand-ink` | `#fffdf8` | `#0a1412` | Text inside `--rt-brand` primary buttons |
| `--rt-brand-soft` | `#e3f1ee` | `rgba(79, 209, 181, 0.14)` | Soft brand tint |
| `--rt-ok` | `#156947` | `#5ce09e` | **Verified checks only:** passed checks, frozen authority, refused bench |
| `--rt-ok-soft` | `#e3f3eb` | `rgba(92, 224, 158, 0.14)` | Verified badge & callout fill |
| `--rt-warn` | `#9a6209` | `#eab64d` | **Caution / limits only:** watcher assumptions, slow feeds, voided |
| `--rt-warn-soft` | `#f7eed9` | `rgba(234, 182, 77, 0.14)` | Caution badge & callout fill |
| `--rt-bad` | `#b5382a` | `#f27c6e` | **Failures / risk only:** failed checks, missed attacks, void warning, errors |
| `--rt-bad-soft` | `#f9e6e3` | `rgba(242, 124, 110, 0.15)` | Failure badge & callout fill |
| `--rt-shadow-folio` | `6px 7px 0 -1px #e2ddd1, 6px 7px 0 0 #161614` | `none` | Tactile stacked-paper folio offset shadow (light mode) |

---

## 2. Typography Scale

- **Display / Editorial Serif (`--rt-serif`):** `"Newsreader"`, `Georgia`, serif (italic emphasis for key guarantees)
- **Interface Sans (`--rt-sans`):** `"DM Sans"`, `system-ui`, `-apple-system`, sans-serif
- **Monospace (`--rt-mono`):** `"IBM Plex Mono"`, `ui-monospace`, `SFMono-Regular`, `Menlo`, monospace (`tabular-nums`)

| Role | Font & Size | Weight | Tracking | Line Height |
|---|---|---|---|---|
| Hero H1 | `--rt-serif`, `clamp(34px, 5.2vw, 54px)` | `400` | `-0.025em` | `1.03` |
| Page H1 | `--rt-serif`, `clamp(30px, 4vw, 44px)` | `400` | `-0.02em` | `1.08` |
| Section H2 | `--rt-serif`, `clamp(22px, 2.6vw, 30px)` | `400` | `-0.015em` | `1.15` |
| Card H3 | `--rt-sans`, `17px` | `600` | `-0.01em` | `1.3` |
| Big Metric | `--rt-mono`, `clamp(28px, 3.8vw, 40px)` | `600` | `-0.03em` | `1.06` |
| Lead | `--rt-sans`, `16.5px` | `400` | `0` | `1.54` |
| Body & Inputs | `--rt-sans`, `16px` | `400` | `0` | `1.55` |
| Table / Compact | `--rt-sans`, `14.5px` | `400` | `0` | `1.48` |
| Eyebrow / Header | `--rt-mono`, `11.5px` uppercase | `600` | `0.11em` | `1.2` |

---

## 3. Shape Language, Spacing & Navigation

- **Container:** `max-width: 1160px`, horizontal gutter `14px` on mobile (`<768px`), `24px` on desktop (`>=900px`).
- **Sharp archival geometry:** `4px` radius on folio sheets, buttons, and inputs; `1.5px solid var(--rt-rule-strong)` borders; stacked-paper offset shadow in light mode; dashed perforated tear-lines (`.folio-tear`) separating receipt headers from cryptographic checks.
- **Double-ruled masthead header:** `border-bottom: 4px double var(--rt-rule-strong)` with brand seal mark, horizontal text links with bottom underline active indicator (`2px solid var(--rt-brand)`), live wallet status indicator, light/dark toggle, and clean mobile drawer menu at `<900px`.

---

## 4. Signature Animations & Motion Rules

1. **Rule-Hash Seal & Ink Stamp (`rt-line-in` + `rt-thump`):** On `/create` pre-commit, home hero, and `/receipt`, SHA-256 `rules_hash` / `sources_hash` strings reveal via a crisp horizontal `clip-path` wipe while the double-bordered `SEALED` / `VERIFIED` / `VOID` ink stamp presses into place (`scale(1.45) → 1`, tilted `-4deg`).
2. **Animated Receipt Check Sequence (`rt-line-in` staggered `70ms` per row):** On `/receipt`, each cryptographic verification check cascades smoothly into the ruled check ledger as its `PASS`/`FAIL` stamp resolves.
3. **Chronometer Heartbeat Pulse (`/status`):** Animated SVG ECG trace (`stroke-dashoffset` sweep) and live concentric pulse dot on the Railway keeper card + synchronized live dot on fresh Pyth feeds.
4. **Skeleton Loaders:** Subtle archival shimmer bars inside folio cards with readable `aria-busy="true"` status text while reading Solana devnet.
5. **Accessibility (`prefers-reduced-motion: reduce`):** Disables every keyframe, transition, ECG sweep, and shimmer immediately; every stamp, hash, and check row renders at full opacity and resting position with zero delay.
