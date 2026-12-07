# Design Research: Cross-Project Visual & Motion Study

Research conducted strictly **read-only** on 7 Dec 2026 across four projects in `/Users/mac/Desktop/Hackathons/`: `veto`, `closed-door`, `accord`, and `oathline`. Zero files in those repositories were modified, and no `.env` files or secrets were read.

---

## 1. Authorship, Ownership & License Audit

| Project | Path | Git Authorship (`git shortlog -sne`) | License (`LICENSE` / `package.json`) | Ownership Status | Reuse Policy |
|---|---|---|---|---|---|
| **closed-door** | `/Users/mac/Desktop/Hackathons/closed-door` | 34 commits — `Emmanuel Olagbemisoye <olagbemisoyee@gmail.com>` | No `LICENSE` file (`"private": true`) | **User's own project** | Read-only study; explicit confirmation requested before reusing any specific pattern or CSS utility |
| **veto** | `/Users/mac/Desktop/Hackathons/veto` | 119 commits — `0xdopewilly <163073412+0xdopewilly@users.noreply.github.com>` | **MIT License** (`Copyright (c) 2026 0xdopewilly`) | Third-party (not user's) | Inspiration only — zero source, text, icons, images, or names copied |
| **accord** | `/Users/mac/Desktop/Hackathons/accord` | 364 commits — `Adityaakr <08quant@gmail.com>` | **MIT License** (`Copyright (c) 2026 Accord contributors`) | Third-party (not user's) | Inspiration only — zero source, text, icons, images, or names copied |
| **oathline** | `/Users/mac/Desktop/Hackathons/oathline` | 52 commits — `Anshv784 <anshv784@gmail.com>` | **MIT License** (`Copyright (c) 2026 Ansh Verma`) | Third-party (not user's) | Inspiration only — zero source, text, icons, images, or names copied |

---

## 2. Reference Screenshots Captured (`390px` & `1280px`)

All eight screenshots were captured live with Playwright headless Chromium (`deviceScaleFactor: 2`) under `docs/evidence/ui/research/`:

- **Veto** (`https://veto-beta.vercel.app/`): `veto-390.png`, `veto-1280.png`
- **Closed-Door** (`https://cd-home-bjzez.sprites.app/`): `closed-door-390.png`, `closed-door-1280.png`
- **Accord** (`https://accordweb-production.up.railway.app/`): `accord-390.png`, `accord-1280.png`
- **Oathline** (`https://oathline.anshverma.tech/`): `oathline-390.png`, `oathline-1280.png`

---

## 3. Extracted Design Principles by Project

### A. Veto — Kinetic Consumer-Fintech Precision
- **Type Scale:** `Mona Sans` + `JetBrains Mono`. High-impact display (`clamp(40px, 11.4vw, 56px)` mobile / up to `64px` desktop, weight `500`, tight tracking `-0.045em`, line-height `0.98`); light-weight desktop page titles (`46px`, weight `300`); body `15–17px`.
- **Color:** High-contrast dark-first (`#000000` ground, `#111111` cards, `#1a1a1a` tiles, `#242424` controls, `#f2f1e9` warm sand ink) + full sand light theme (`#f2f1e9` ground, `#ffffff` cards). Tri-color semantic fills: `#00ec97` mint green (hero/pass), `#ff7966` coral (veto/danger), `#9797ff` periwinkle (pending).
- **Spacing & Density:** `1280px` max frame with `12px` phone / `24px` desktop outer gutters. Low-to-medium density with generous internal card padding (`24–32px`) and clear alternating block contrast.
- **Shape Language:** Expressive rounded geometry (`34px` hero with concave bottom notch scoop, `28px` cards, `20px` nested tiles, `999px` pill CTAs & floating glass header capsule).
- **Motion Patterns:** Spring physics via CSS `linear()` curves (`495ms` UI, `570ms` bounce, `790ms` surface), tactile `.press` squeeze (`scale(0.96)`), desktop pointer-tracking border spotlight, circular View Transitions clip-path theme reveal, 2-stroke SVG loader with radial halo and shimmering text caption, traveling light packets in a 4-node circuit, tilted `-2deg` slam stamp.
- **Component Behavior:** Floating top capsule collapses to a full-width overlay drawer on phones; tables switch to stacked 3-column mobile grids via `data-label`; horizontal figures separated by 1px vertical hairlines.

### B. Closed-Door *(User's Own Project)* — Dual-Register Editorial Paper & Dark Machine Room
- **Type Scale:** `Instrument Serif` (display `clamp(2.6rem, 6.4vw, 5.2rem)`, italic emphasis on the punchline, section H2 `clamp(1.9rem, 3.6vw, 2.8rem)`) + `Inter` (UI body `16px`, uppercase tracked eyebrows `0.14em`) + `JetBrains Mono` (tabular numbers, hashes, serials).
- **Color:** Explicit **two-register architecture** — `paper` register (`#f4f1e6` warm paper with subtle horizontal ruled micro-texture, `#f8f6ee` sheet, `#1b2130` deep navy-charcoal ink) for human-auditable documents, vs. `room` register (`#050505` black, `#0f0f0e` dark card, `#f1efe6` ink) for live automated rooms. Shared semantic signals: `#1f7a52` ok, `#c0362c` stop, `#2f4fa2` key/authorized, `#6b4fd8` agent.
- **Spacing & Density:** `1120px` main / `760px` narrow reading column (`66ch` measure), generous vertical section rhythm (`72px` desktop / `48px` mobile) separated by crisp `1px` rules. Medium editorial density.
- **Shape Language:** Sharp **archival document** geometry — `0px`–`2px` corners on `.sheet` & `.ledger` tables with bold `1.5px` dark borders and tactile offset paper stack shadow (`8px 10px 0`), contrasted against `999px` pill CTAs and `4px` double-bordered rubber ink stamps.
- **Motion Patterns:** Purposeful document mechanics — `thump` spring stamp (`scale(1.8)` + slight blur settling to `-4deg` tilt), `lineIn` horizontal clip-path wipe (`inset(0 100% 0 0)` → `0`) on verification table rows, SVG line `draw` on charts, full-screen 3D perspective swinging-door loader with step progress dots, strict `prefers-reduced-motion` disablement.
- **Component Behavior:** Hero places an authentic tilted "Sealed Mandate" artifact (with redacted field, SHA-256 hashes, and double-bordered stamp) directly beside the value proposition; 4-column bordered stat strip collapses to 2×2 on mobile; verification page pairs a prominent verdict stamp with an interactive tamper-test bar and tabular check ledger.

### C. Accord — Institutional Control Plane
- **Type Scale:** `Host Grotesk` (disciplined weight `400` headlines — `40px` H1, `30px` H2, `22px` H3, tight `-0.04em` tracking; body `14px` / `16px` large) + `JetBrains Mono` for all numbers, states, and error codes.
- **Color:** Deep carbon-pine dark default (`rgb(8, 10, 9)` ground, `rgb(19, 21, 23)` strong elevation, `rgb(35, 35, 38)` medium elevation) + warm neutral light theme (`rgb(246, 246, 244)`). Restrained status accents: muted teal (`rgb(145, 207, 181)` dark / `rgb(28, 112, 85)` light), gold warning (`rgb(212, 177, 68)`), and vivid crimson (`rgb(255, 34, 68)`) strictly reserved for refusals. Explicit WCAG AA contrast verification noted directly in tokens (`>= 4.5:1`).
- **Spacing & Density:** `1080px` marketing / `1200px` app container (`32px` desktop / `16px` mobile gutter). High-density operational clarity — product UI preview sits right below the hero CTAs.
- **Shape Language:** Crisp architectural rectangles (`4px` sm, `8px` default buttons/cards, `12px` large containers) with 8%–14% alpha hairlines (`rgba(255,255,255,0.08)`) and a subtle diagonal teal weave background texture (`.texture`).
- **Motion Patterns:** Calm and understated — `6px` `450ms` `page-in` rise, `40ms` staggered list rows, subtle `-2px` card hover lift, zero flashy loops.
- **Component Behavior:** Single-row top nav with crisp rectangular white primary CTA + theme toggle; live testnet callout embeds real error code (`ERR_PAYEE_MISMATCH`) directly in mono beside a keyless verify link; high-density app chrome uses side-by-side list + detail + activity inspector panels.

### D. Oathline — Notarial Legal Record
- **Type Scale:** `Fraunces` (optical soft serif for headlines & large figures, italic emphasis) + `IBM Plex Sans` (400/500/600 UI text, `12px` uppercase `0.08em` section labels) + `IBM Plex Mono` (hashes, keys, timestamps).
- **Color:** Warm vellum default (`#f3eee3` ground with subtle `28px` laid-paper horizontal chain lines, `#fbf8f1` sheet, `#1b1713` ink, `#574e44` secondary at `7.6:1` contrast) + automatic `prefers-color-scheme: dark` (`#15120f` / `#1c1915`). One single brand hue: oxblood wax seal (`#7a1f1a` light / `#d98b78` dark). Semantic statuses (`pass` `#1f5c3d`, `fail` `#9a3412`, `wait` `#765708`) only where meaning exists — zero decorative gradients or glows.
- **Spacing & Density:** `max-w-6xl` (`1152px`), calm editorial breathing room, clear double-rule header divider (`border-double` style) and crisp top/bottom horizontal rules framing the 4-column metric ledger.
- **Shape Language:** Flat, zero-shadow notarial sheets (`1px` borders, `4px`–`6px` subtle radii on buttons and panels).
- **Motion Patterns:** Ceremonial restraint — one-shot `ink-draw` continuous-line SVG signature (`1.8s`), `seal-press` stamp settle (`scale(1.25) rotate(-14deg)` → `-8deg`), and subtle `4px` `260ms` `fade-in`.
- **Component Behavior:** Clean masthead with active underline indicator; hero pairs italic-accented claim + 2 solid/outline buttons with a single iconic seal emblem; 4-column ruled stat bar wraps to 2×2 on `390px` phones.

---

## 4. Cross-Project Takeaways for Resolution Receipts

| Principle | What works best across all 4 | How Resolution Receipts should apply it |
|---|---|---|
| **Proof on the first screen** | Closed-Door's sealed mandate card, Veto's live pipeline + refusal stamp, Accord's inline `ERR_PAYEE_MISMATCH` callout | Show a real live on-chain artifact (committed rules hash + 4-stage lifecycle + keyless "Try without a wallet" path) immediately above the fold. |
| **Color = Truth only** | Oathline & Accord strictly gate status hues to verified/refused/pending states with measured WCAG AA contrast | Reserve verified accent + checkmark strictly for checks that actually passed (`c.ok === true`, `snap.upgrade === null`, `REFUSED`/`FLAGGED` bench guards). |
| **Typography carries hierarchy** | Closed-Door & Oathline use serif+sans+mono contrast; Veto & Accord use tight negative-tracked geometric grotesks + tabular mono | Pair one distinctive open-licensed display font + crisp UI sans + tabular mono for every hash, pubkey, strike, price, slot, and CLI command. |
| **Ceremonial yet fast motion** | Veto's SVG draw loader + circuit packets; Closed-Door's stamp thump + `lineIn` check wipe; Oathline's `ink-draw` seal | Build three domain-native animations: (1) rule-hash seal lock, (2) sequential receipt check cascade, (3) `/status` keeper heartbeat pulse — all under `prefers-reduced-motion` guard. |
| **390px phone ergonomics** | Veto's clean top capsule + drawer, Closed-Door's 2×2 stat grid, Oathline's readable stacked layout | Mobile-first `390px` layout with `>= 44px` tap targets, `16px` form inputs, zero horizontal overflow, and `data-label` stacked audit tables. |

---

## 5. Candidate Reuse from Your Own Project (`closed-door`)

Because `closed-door` is **your own repository** (`Emmanuel Olagbemisoye`), we will **not** reuse any code from it without your explicit confirmation. If you pick Direction 2 (or want to mix it into Direction 1 or 3), the specific patterns we could optionally reuse (and declare in `README.md`) are:
1. The double-bordered CSS rubber-stamp treatment (`border: 4px double`, subtle `mix-blend-mode` + `thump` keyframe) for `VERIFIED` / `VOID` receipt stamps.
2. The `lineIn` horizontal `clip-path: inset(0 100% 0 0)` reveal keyframe for sequential receipt check rows.

Otherwise, we will build 100% of Resolution Receipts' new CSS and TypeScript from scratch.
