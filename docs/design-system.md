# Resolution Receipts — Design System

This document specifies the complete visual language, CSS token architecture, typography scale, spacing, radii, shadows, loading states, animations, and component styles for Resolution Receipts (`web/src/`).

## Provenance & Clean-Room Note

- **Visual reference studied (read-only):** Veto (`/Users/mac/Desktop/Hackathons/veto`, MIT License, Copyright (c) 2026 `0xdopewilly`). Never modified; no `.env` or secret files read.
- **What was studied:** dark-first high-contrast palette (`#000000` ground, `#111111` cards, `#f2f1e9` sand ink, `#00ec97` mint green, `#ff7966` coral, `#9797ff` periwinkle) and matching sand light theme, `Mona Sans` + `JetBrains Mono` typography, `1280px` floating glass header frame, `34px`/`28px`/`20px`/`999px` surface geometry, spring physics easing, pointer-tracking card spotlight, press squeeze, SVG stroke-draw seal loader with radial halo & shimmering caption, circuit pipeline animation, and responsive stacked tables.
- **Clean-room implementation:** Zero Veto source files, React components, text, images, or logos were copied. Every token (`--rt-*`), CSS rule (`web/src/style.css`), SVG mark, seal loader, lifecycle circuit, stepper, and page (`web/src/ui.ts`, `web/src/main.ts`, `web/src/pages/*`) is written from scratch in vanilla TypeScript for Resolution Receipts.

---

## 1. Color Tokens (`--rt-*`)

Dark theme is the default (`:root`, `color-scheme: dark`). Light theme activates via `:root[data-theme="light"]` with a circular View Transitions reveal expanding from the theme toggle.

| Token | Dark (Default) | Light | Semantic Role |
|---|---|---|---|
| `--rt-ground` | `#000000` | `#f2f1e9` | Page canvas |
| `--rt-card` | `#111111` | `#ffffff` | Primary section & panel surface |
| `--rt-tile` | `#1a1a1a` | `#f7f6f1` | Nested tile inside cards, nav pill track |
| `--rt-control` | `#242424` | `#ebe9e0` | Secondary buttons, icon buttons, chips |
| `--rt-control-hover` | `#2c2c2c` | `#e2e0d5` | Interactive control hover state |
| `--rt-input` | `#0e0e0e` | `#ffffff` | Form inputs and selects |
| `--rt-hairline` | `#262626` | `#e3e1d7` | Row dividers & card hairlines |
| `--rt-track` | `#222222` | `#e6e4da` | Progress bar & timeline tracks |
| `--rt-outline` | `#3a3a3a` | `#cdcbc0` | Input borders & outline buttons |
| `--rt-ink` | `#f2f1e9` | `#0b0b0b` | Primary text & inverted sand sections |
| `--rt-muted` | `#acaba6` | `#5c5b56` | Secondary copy, captions, labels |
| `--rt-dim` | `#757575` | `#6f6e69` | Low-emphasis metadata, units |
| `--rt-mint` | `#00ec97` | `#00ec97` | Hero fill, primary CTA, verified node fill |
| `--rt-mint-fg` | `#00ec97` | `#007a4a` | Verified text & links (contrast-safe in both themes) |
| `--rt-mint-tint` | `#0b2a1e` | `#d9f6e9` | Verified callout background |
| `--rt-mint-soft` | `rgba(0, 236, 151, 0.14)` | `rgba(0, 190, 120, 0.14)` | Soft verified badge fill |
| `--rt-mint-ink` | `#002d1d` | `#002d1d` | Secondary text on mint fills |
| `--rt-coral` | `#ff7966` | `#ff7966` | Refusal / missed / alert fill |
| `--rt-coral-fg` | `#ff7966` | `#c23a24` | Error / missed / warning text |
| `--rt-coral-tint` | `#2e1612` | `#ffe6e0` | Error / void-warning callout background |
| `--rt-coral-soft` | `rgba(255, 121, 102, 0.15)` | `rgba(255, 121, 102, 0.18)` | Soft refusal badge fill |
| `--rt-coral-ink` | `#3a1a14` | `#3a1a14` | Secondary text on coral cards |
| `--rt-violet` | `#9797ff` | `#9797ff` | Pending / watcher / window-open fill |
| `--rt-violet-fg` | `#9797ff` | `#4f4fcf` | Pending / watcher text |
| `--rt-violet-tint` | `#1b1b33` | `#e9e9ff` | Caution / watcher callout background |
| `--rt-violet-soft` | `rgba(151, 151, 255, 0.16)` | `rgba(151, 151, 255, 0.2)` | Soft pending / watcher badge fill |
| `--rt-on-accent` | `#000000` | `#000000` | Text on mint, coral, or violet fills |
| `--rt-on-ink` | `#f2f1e9` | `#f2f1e9` | Text on black controls over accent fills |
| `--rt-panel` | `#000000` | `#ffffff` | Contrasting card nested inside the mint hero |
| `--rt-bar-glass` | `rgba(22, 22, 22, 0.88)` | `rgba(255, 255, 255, 0.86)` | Floating capsule header glass |
| `--rt-overlay-glass` | `rgba(24, 24, 24, 0.96)` | `rgba(255, 255, 255, 0.98)` | Mobile drawer overlay glass |
| `--rt-backdrop` | `rgba(0, 0, 0, 0.72)` | `rgba(24, 22, 14, 0.32)` | Drawer scrim |
| `--rt-spot` | `rgba(242, 241, 233, 0.38)` | `rgba(0, 0, 0, 0.16)` | Desktop pointer-tracking border spotlight |

**Truth-color rule:** `--rt-mint` / `--rt-mint-fg` with a checkmark is rendered **only** when an on-chain or bench check genuinely passed.

---

## 2. Typography Scale

- **Display & UI (`--rt-font-sans`):** `"Mona Sans"`, `system-ui`, `-apple-system`, `"Segoe UI"`, `sans-serif`
- **Monospace (`--rt-font-mono`):** `"JetBrains Mono"`, `ui-monospace`, `SFMono-Regular`, `Menlo`, `monospace`

| Role | Size | Weight | Tracking | Line Height |
|---|---|---|---|---|
| Landing Hero H1 | `clamp(40px, 5.4vw, 62px)` | `500` | `-0.045em` | `0.98` |
| Page H1 | `clamp(34px, 4.4vw, 52px)` | `500` (`400` desktop) | `-0.04em` | `1.04` |
| Section H2 | `clamp(24px, 2.8vw, 34px)` | `600` | `-0.03em` | `1.12` |
| Card H3 | `18px` | `600` | `-0.015em` | `1.25` |
| Big Stat Figure | `clamp(36px, 4.6vw, 50px)` | `400` | `-0.04em` | `1.04` |
| Lead Paragraph | `17px` | `400` | `0` | `1.52` |
| Body / Inputs | `16px` | `400` | `0` | `1.55` |
| Table / Compact | `15px` | `400` | `0` | `1.48` |
| Meta / Caption | `13.5px` | `400` | `0` | `1.45` |
| Pill / Eyebrow | `12px`–`13px` | `600` | `0.01em` | `1.2` |

---

## 3. Spacing, Radii & Shadows

- **Frame:** `max-width: 1280px`; outer horizontal padding `12px` on phones (`<900px`) and `24px` on desktop (`>=900px`). Every block (header bar, hero panel, section cards, inverted sand panel, footer) aligns to the exact same outer rail.
- **Radii:** `--rt-r-hero: 34px`, `--rt-r-card: 28px`, `--rt-r-tile: 20px`, `--rt-r-input: 16px`, `--rt-r-pill: 999px`.
- **Shadows:**
  - `--rt-shadow-card`: `none` (dark) / `0 1px 2px rgba(0,0,0,0.04), 0 10px 30px -12px rgba(0,0,0,0.08)` (light)
  - `--rt-float-shadow`: `0 20px 50px rgba(0,0,0,0.6)` (dark) / `0 1px 2px rgba(0,0,0,0.06), 0 16px 40px -12px rgba(0,0,0,0.2)` (light)
  - Hero nested panel shadow: `0 36px 72px -36px rgba(0,0,0,0.68)`

---

## 4. Motion & Loading States

### Easing & Spring Curves
- `--rt-ease-out-expo`: `cubic-bezier(0.16, 1, 0.3, 1)`
- `--rt-ease-rise`: `cubic-bezier(0.2, 0.8, 0.2, 1)`
- `--rt-ease-stamp`: `cubic-bezier(0.2, 1.3, 0.35, 1)`
- `--rt-ease-pop`: `cubic-bezier(0.2, 1.5, 0.4, 1)`
- `--rt-spring-ui` (`495ms`) & `--rt-spring-bounce` (`570ms`) & `--rt-spring-surface` (`790ms`): CSS `linear()` spring curves.

### Loading States
1. **Receipt Seal Loader (`.rt-loader-screen`):** Full-section loading state for async on-chain views (`/receipt`, `/market`, `/status`). Displays our custom 2-stroke SVG receipt-check seal (`pathLength="1"`, sequential `stroke-dashoffset` draw over `1.8s`, gentle `scale(1.08)` seal pulse at `50%`), a pulsing soft mint/coral radial halo (`.rt-halo`), and a left-to-right shimmering gradient caption (`.rt-caption`).
2. **Skeleton Shimmer Blocks (`.skeleton-card`, `.skeleton-line`):** Inline loading placeholders for secondary grids and live price probes, always paired with readable `aria-busy="true"` status text.

### Interactive Animations
- **Press feedback (`.press`):** `scale(0.96)` in `90ms` on `:active`, bouncing back on release with `--rt-spring-bounce`.
- **Pointer spotlight (`.spot`):** Desktop-only (`hover: hover` + `pointer: fine`) subtle `translateY(-2px)` lift + `1px` masked radial border highlight following pointer `--mx`/`--my`.
- **Line reveal (`.lr-line` / `.lr-inner`):** Staggered `translateY(105%) rotate(1.2deg)` → `none` masked headline reveal.
- **Lifecycle Circuit (`.circuit`):** 4 circular nodes (`Committed` → `Trading` → `Settled` → `Receipt`) joined by SVG track lines with an animated traveling mint packet (`.circuit-packet`) and pulsing violet ring (`.wait-pulse`) on active waiting/window states.
- **Proof Timeline (`.timeline`):** Vertical receipt verification rail with growing connector lines (`scaleY(0)` → `1`) and circular mint/coral step nodes.
- **Slam Stamp (`.slam`):** Tilted `-2deg` proof card overlapping the hero pipeline panel with spring slam entrance.
- **Proportional Bar Draw (`.bar-fill`):** `scaleX(0)` → `1` horizontal bars for attack bench & devnet ratios.
- **Theme Switch Reveal:** Circular `clip-path: circle(0 → 150vmax)` View Transition originating at the theme toggle button.
- **Reduced Motion (`prefers-reduced-motion: reduce`):** All transforms, springs, traveling packets, shimmers, and halos stop cleanly; captions fall back to solid `--rt-muted`; every word is immediately visible.

---

## 5. Component Inventory (Vanilla TS)

- **Capsule Header (`main.ts`):** Brand mark + centered pill nav + wallet pill (live green dot, address, disconnect / Connect Solflare / Throwaway) + circular theme button + morphing 2-bar mobile menu drawer.
- **Hero Panel (`home.ts`):** Mint green `34px` block with concave bottom notch + scroll pill, left text/CTAs ("Try without a wallet" black pill with mint arrow circle, "Create a market" outline pill), right dark pipeline card + overlapping coral/mint live proof stamp.
- **Lifecycle Stepper & Circuit (`ui.ts`):** `lifecycleStepper()` / `lifecycleCircuit()` mapping real on-chain `Receipt["phase"]` (`committed`, `trading`, `window`, `settled`, `voided`, `stuck`, `receipt`) to 4 distinct node states.
- **Three-Figure Hairline Bar (`home.ts`, `status.ts`):** 3 equal stat columns separated by `1px` vertical hairlines on desktop, stacking cleanly on `390px` phones.
- **Inverted Sand Editorial Block (`home.ts`):** High-contrast warm sand (`#f2f1e9` on dark / `#0b0b0b` on light) 4-step workflow grid with hairline top rules.
- **Pill Buttons (`.btn`):** `primary` (mint), `ink` (black pill with arrow circle), `secondary` (`--rt-control`), `soft` (`--rt-mint-soft`), `danger` (`--rt-coral`), `ghost` (outline).
- **Verified Badges (`verifiedBadge()`):** Checkmark rendered strictly when `passed === true`.
- **Responsive Stacked Tables (`.table-wrap.stack`):** Full horizontal tables on desktop; clean stacked key-value cards with `data-label` headers on `<=720px`.
- **Human-Readable Errors (`humanError()`):** Translates raw Solana/Anchor/pm-AMM errors (`0x1777`, `User rejected`, `429`, `Insufficient`, `BeforeWindow`, `AfterWindow`, `NotEarlier`, `TooEarlyToFinalize`, `TooEarlyToVoid`) into actionable plain English.
