# Resolution Receipts — Design System

This document defines the visual language, CSS token architecture, layout grammar, component inventory, and motion rules for the Resolution Receipts web app (`web/src/`).

## Provenance & Reference Note

- **Visual reference studied (read-only):** Veto (`/Users/mac/Desktop/Hackathons/veto`, MIT License, Copyright (c) 2026 `0xdopewilly`).
- **What was studied:** layout framing (1280px floating capsule top bar, layered card/tile/control surfaces, generous radii, responsive stacked tables, proof-rail steppers, dual theme token architecture, reduced-motion discipline).
- **What was NOT copied:** zero Veto source files, React components, CSS modules, copy text, brand marks, images, or names were copied. Resolution Receipts is built from scratch in vanilla TypeScript + one CSS variable sheet (`web/src/style.css`) with its own warm "printed receipt" identity, palette, typography, and domain components.

---

## 1. Visual Identity: Calm Archival Receipt

Resolution Receipts is an independent audit tool for self-settling markets. It should feel like a **clean cryptographic receipt on warm archival paper** — calm, legible, high-contrast, and skeptical by default — rather than a neon trading terminal.

- **Default theme (`light`):** warm archival parchment ground, crisp white receipt sheets, hairline borders, deep pine-charcoal ink, and dashed receipt-tear dividers inside verification sheets.
- **Secondary theme (`dark`):** low-glare nocturnal slate ground with soft elevation steps and muted contrast, toggleable from the top bar and persisted in `localStorage` (`rt:theme`) without first-paint flash.

---

## 2. Color Tokens

All color values live in `:root` (light default) and `:root[data-theme="dark"]` under the `--rt-*` namespace.

| Token | Light (Default) | Dark | Semantic Role |
|---|---|---|---|
| `--rt-ground` | `#f4f2ea` | `#0d100f` | Page canvas (archival sand / nocturnal slate) |
| `--rt-sheet` | `#ffffff` | `#151917` | Primary card & receipt sheet surface |
| `--rt-tile` | `#f8f7f2` | `#1c211f` | Nested surface inside a sheet (sub-panels, table stripes, pills) |
| `--rt-control` | `#eceae0` | `#252c29` | Interactive button/chip fill at rest |
| `--rt-control-hover` | `#e2dfd2` | `#2f3834` | Interactive button/chip hover fill |
| `--rt-line` | `#e4e1d6` | `#28302c` | Standard hairline border & table divider |
| `--rt-line-strong` | `#cdc9ba` | `#3a4540` | Input borders, dashed receipt tear-lines |
| `--rt-ink` | `#121715` | `#f2f0e8` | Primary body & heading text |
| `--rt-muted` | `#59615c` | `#a4aca7` | Secondary explanations, captions, labels |
| `--rt-dim` | `#747c77` | `#77807b` | Metadata, placeholder text, inactive icons |
| `--rt-ink-btn` | `#131c18` | `#f2f0e8` | Primary high-contrast button fill |
| `--rt-ink-btn-fg` | `#f6f5ef` | `#0f1512` | Text inside `--rt-ink-btn` |
| `--rt-verified` | `#0b7453` | `#2ad096` | **Verified proof only:** passed checks, frozen authority, YES/refused |
| `--rt-verified-soft` | `#e4f5ee` | `rgba(42, 208, 150, 0.14)` | Soft surface behind verified badges & callouts |
| `--rt-verified-ink` | `#08583e` | `#6ee7bc` | High-contrast verified text on soft surface |
| `--rt-caution` | `#a15c07` | `#efb24c` | **Caution / limit only:** watcher assumption, slow feed, voided, stated |
| `--rt-caution-soft` | `#fdf4e2` | `rgba(239, 178, 76, 0.14)` | Soft surface behind caution badges & callouts |
| `--rt-caution-ink` | `#7a4404` | `#f6cb7d` | High-contrast caution text on soft surface |
| `--rt-refusal` | `#b83227` | `#f2746b` | **Failure / risk only:** failed check, missed attack, void warning, error |
| `--rt-refusal-soft` | `#fdeceb` | `rgba(242, 116, 107, 0.15)` | Soft surface behind error callouts & missed badges |
| `--rt-refusal-ink` | `#8e231a` | `#f8a39c` | High-contrast failure text on soft surface |
| `--rt-bar-glass` | `rgba(255, 255, 255, 0.86)` | `rgba(21, 25, 23, 0.88)` | Frosted floating header capsule |
| `--rt-backdrop` | `rgba(18, 23, 21, 0.34)` | `rgba(0, 0, 0, 0.68)` | Mobile drawer overlay backdrop |

**Status rule:** One semantic color means one truth state. `--rt-verified` is never used decoratively on unchecked or unverified claims.

---

## 3. Typography & Type Scale

- **Sans (`--rt-font-sans`):** `"Instrument Sans"`, `-apple-system`, `BlinkMacSystemFont`, `"Segoe UI"`, `sans-serif`
- **Monospace (`--rt-font-mono`):** `"JetBrains Mono"`, `ui-monospace`, `SFMono-Regular`, `Menlo`, `monospace`

Every address, rules hash, sources hash, transaction signature, slot, strike price, USDC amount, percentage, and CLI command uses `--rt-font-mono`.

| Token | Size | Line Height | Weight | Tracking | Usage |
|---|---|---|---|---|---|
| `--rt-t-hero` | `clamp(32px, 5vw, 52px)` | `1.06` | `600` | `-0.035em` | Home first-screen headline |
| `--rt-t-h1` | `clamp(28px, 3.6vw, 40px)` | `1.12` | `600` | `-0.03em` | Page titles (`/create`, `/market`, `/receipt`, `/status`, `/bench`) |
| `--rt-t-h2` | `clamp(20px, 2.2vw, 25px)` | `1.2` | `600` | `-0.02em` | Major section headings |
| `--rt-t-h3` | `17px` | `1.3` | `600` | `-0.01em` | Card headers & step titles |
| `--rt-t-lead` | `17px` (`18px` desktop) | `1.5` | `400` | `-0.005em` | One-sentence page lead |
| `--rt-t-body` | `16px` | `1.55` | `400` | `0` | Body copy & all form inputs (prevents mobile iOS zoom) |
| `--rt-t-table` | `14.5px` | `1.45` | `400` | `0` | Data table cells & checklist details |
| `--rt-t-small` | `13.5px` | `1.45` | `400` | `0` | Subtitles, metadata, timestamps, captions |
| `--rt-t-micro` | `12px` | `1.2` | `600` | `0.02em` | Status pills, uppercase eyebrows, step labels |

---

## 4. Spacing, Radii & Elevation

### Spacing Scale (4px base)
- `--rt-s-1`: `4px`, `--rt-s-2`: `8px`, `--rt-s-3`: `12px`, `--rt-s-4`: `16px`, `--rt-s-5`: `20px`, `--rt-s-6`: `24px`, `--rt-s-8`: `32px`, `--rt-s-10`: `40px`, `--rt-s-12`: `48px`

### Corner Radii
- `--rt-r-sheet`: `24px` (main cards, hero container, receipt sheets)
- `--rt-r-tile`: `16px` (nested sub-cards, callouts, code blocks, table containers)
- `--rt-r-input`: `12px` (form inputs, select dropdowns)
- `--rt-r-pill`: `999px` (all buttons, nav items, status badges, floating top bar)

### Elevation & Hairlines
- Sheets rely on **1px hairlines** (`border: 1px solid var(--rt-line)`) and subtle elevation steps (`--rt-ground` → `--rt-sheet` → `--rt-tile`), not heavy drop shadows.
- `--rt-shadow-bar`: `0 8px 28px -12px rgba(18, 23, 21, 0.14)` (light) / `0 16px 40px -12px rgba(0, 0, 0, 0.55)` (dark) — reserved for the sticky floating capsule header and mobile menu sheet.
- `--rt-shadow-sheet`: `0 1px 2px rgba(18, 23, 21, 0.04), 0 10px 24px -16px rgba(18, 23, 21, 0.08)` (light) / `none` (dark).

---

## 5. Layout Patterns (Mobile-First 390px → Desktop 1280px)

- **Unified frame:** max-width `1160px`, horizontal gutter `12px` on phones (`<768px`) and `24px` on desktop (`>=900px`). Header bar, page content, and footer align to the exact same outer edges.
- **Floating capsule header:** sticky rounded bar with brand lockup (`Resolution Receipts`), centered pill navigation on desktop (`>=960px`), wallet status pill + theme toggle, and a clean accessible mobile menu drawer on narrow screens (`<960px`) with Esc close and backdrop click.
- **First screen (`/`)**: single calm hero sheet — one-sentence explanation, primary **"Try without a wallet"** CTA (opens a real pre-settled receipt immediately), secondary **"Create a market"** CTA, and compact live lifecycle strip.
- **Responsive grids:** 1 column at `390px`, 2 columns (`>=720px`) or 3 columns (`>=900px`) for stat tiles and split panels.
- **Responsive tables:** desktop renders clean horizontal tables with hairline row dividers and right-aligned monospace numbers; at `<=720px`, tables wrap in a styled scroll container or stack cleanly via `data-label` cards so nothing overflows `390px`.

---

## 6. Component Inventory

Every component is built in vanilla TypeScript (`web/src/ui.ts` + `web/src/pages/common.ts`) and styled via `web/src/style.css`:

1. **Buttons (`.btn`)**: pill-shaped (`min-height: 44px` touch target on standard/large, `36px` compact inline copy buttons). Variants: `.primary` (deep ink fill), `.verified` (verified pine fill for confirmation actions), `.secondary` (soft control fill), `.ghost` (hairline outline), `.danger` (refusal rust outline/fill).
2. **Cards & Receipt Sheets (`.card`, `.receipt-sheet`)**: rounded `24px` container with 1px hairline border; `.receipt-sheet` adds a dashed archival divider (`.receipt-divider`) between header/outcome and cryptographic checks.
3. **Badges & Verified Pills (`.badge`)**: `999px` pill with inline status dot or verified checkmark icon. Variants: `.verified` / `.ok` (ONLY tied to real passing checks), `.stated` (neutral/informational), `.limit` / `.warn` (caution/watcher/voided), `.bad` / `.fail` (error/missed), `.neutral` (open/pending).
4. **Lifecycle Stepper (`.stepper`)**: 4-stage progress rail (`Committed` → `Trading` → `Settled` → `Receipt`), with explicit branching for `Voided` and `Timed out (voidable)`. Each step shows real state (`done`, `active`, `warn`, `pending`) derived strictly from `Receipt["phase"]`.
5. **Wallet Status Pill (`.wallet-pill`)**: live connection indicator in header (green dot + wallet label + truncated address + Disconnect when connected; Connect Solflare + Throwaway wallet triggers when disconnected).
6. **Tables (`.table-wrap`, `.rt-table`)**: caption/header styling, monospace numeric/address cells, mobile `data-label` stacking on narrow screens (`390px`).
7. **Callouts (`.callout`)**: tinted `16px` tile with semantic left accent rule (`.ok`, `.warn`, `.bad`) for verdicts, void warnings, and human-readable errors.
8. **Loading Skeletons (`.skeleton`, `.skeleton-card`)**: animated soft shimmer lines paired with readable `aria-busy="true"` status text so reduced-motion users see clear progress.
9. **Empty & Error States (`emptyState()`, `humanError()`)**: distinguishes "nothing yet" from errors, translates raw Solana/Anchor/pm-AMM errors (`0x1777`, `429`, `User rejected`, `Insufficient`) into plain language with a clear next step.
10. **Toast Notifications (`.toast`)**: floating bottom-right dark pill (`role="status"`, `aria-live="polite"`).

---

## 7. Motion Rules

- **Restraint first:** product transitions stay under `320ms`; press feedback uses `transform: scale(0.98)` on `:active` (`90ms` down, `220ms` cubic-bezier `(0.2, 0.8, 0.2, 1)` up).
- **Subtle entrances:** page cards use a short `260ms` `rise` (`translateY(8px)` → `0`) without blocking readability.
- **No decorative loops:** skeleton shimmer is the only looping animation and is only shown while network data is actively loading.
- **Strict `prefers-reduced-motion: reduce`:** disables all transforms, transitions, and skeleton shimmer immediately; every word and status remains fully visible at rest.
