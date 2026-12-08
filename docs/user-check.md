# Real Trader Feedback (`docs/user-check.md`)

> **Status: 2 async external tester responses recorded (`2026-12-08 UTC`, from 3 verified external devnet wallet trades on `At9vQNAe…`); 0 full 10–15 min think-aloud protocol sessions covering `/create` and `/check` yet.**
> Do not invent, simulate, or paraphrase hypothetical responses here. Only real feedback from real people who opened the app or ran the commands goes into this file, with the date, their verified tx/environment, and what actually happened.

## Purpose

Test whether real prediction-market traders (Polymarket, Kalshi, or on-chain Solana traders):
1. Understand what a **resolution receipt** proves — and what it does **not** prove — without hand-holding.
2. Can complete the end-to-end flow (create from template → share link → trade → inspect receipt) using Solflare on devnet.
3. Find the **Resolution Profile** of plain facts more useful than a 0–100 risk score, and notice the warnings on the Wording panel and Kalshi banner.

## Session protocol (10–15 minutes per trader)

Give the trader the hosted URL (once deployed on Vercel) and **do not explain the UI beforehand**. Ask them to think aloud while attempting four tasks:

1. **First impression (`/`):** "In one sentence, what does this site do? What is the catch?"
2. **Inspect an already-settled receipt (`/receipt/2iwMrdTTdzppF1Syiaa9PRCnj4iBAmQhPKWFXWhmqodu` or `/receipt/ALbZFindpno8ozKbZqN9cnGAmsGgAJgynnEf2FNnGWUe`):** "Do you believe this market settled fairly? What would you still worry about?"
3. **Create and trade (`/create` → `/market/<addr>`):** "Create a SOL/USD market with Solflare (or the throwaway devnet wallet), copy the share link, and place one trade."
4. **Check an external market (`/check`):** "Look up a Polymarket market and a Kalshi market. What does the page tell you, and what do you make of the wording panel?"

## Questions to record verbatim

- **Q1 (Comprehension):** What did they think a receipt guarantees vs. does not guarantee?
- **Q2 (Friction):** Where did they hesitate, get confused, or hit an error (wallet, faucet, templates, waiting for settlement, terminology)?
- **Q3 (Profile vs. score):** Did the Resolution Profile of facts help, or did they still want a single score? Did they read the "not validated" / AUC 0.54 warning?
- **Q4 (Positioning):** Would they care about a resolution receipt on a crypto price market, or only on subjective/news markets?
- **Q5 (One change):** What is the single biggest thing missing that would make them use or trust it with real money?

---

## Recorded sessions

| # | Date (UTC) | Participant / wallet | Environment (browser / wallet) | Tasks completed | Key verbatim quote | Friction / bugs observed | Action taken |
|---|---|---|---|---|---|---|---|
| 1 | `2026-12-08` | External tester #1 (`DKVE1481…`, Telegram group) | Telegram group invite (external devnet wallet; devnet SOL + 1-click test `mUSDC`) | Opened `/market/At9vQNAe…`, claimed test `mUSDC` (`1000`), bought **YES** (`3.00 mUSDC → 5.235322 YES`, tx [`1Tw3foA3…`](https://explorer.solana.com/tx/1Tw3foA3MWxUuqsnBKYgB9PsTnP7m8L8rA5FrvzC8w8JTfAHfaaxQ89Gh3ADHfRXzkhAYvbjDoiEVDVgpqmERoq?cluster=devnet)) | *"THE UI looks very cool and easy to navigate the fact i can even already see how to get test usdc and sol and i can't wait to use this on mainnet hopefully"* | None reported; did not run Q1–Q5 think-aloud interview on `/create` or `/check` | Logged verbatim & verified tx `Finalized` on devnet (`docs/group-run.md`) |
| 2 | `2026-12-08` | External tester #3 (`DCMcLBiy…`, Telegram group) | Telegram group invite (external devnet wallet; devnet SOL + 1-click test `mUSDC`) | Opened `/market/At9vQNAe…`, claimed test `mUSDC` (`1000`), bought **NO** (`5.00 mUSDC → 10.220157 NO`, tx [`25sGoqUs…`](https://explorer.solana.com/tx/25sGoqUsCc2W9M59kGZdTsJz9KqCqqwm4HoUqa3ruWs4Vge4SMD41u8ZTJBGCxa5kqSLYAbacuJavGLK5HJmSQLr?cluster=devnet)) | *"everything looks good and waiting to see the result and will share to few of my groups to help validate more later"* | None reported; did not run Q1–Q5 think-aloud interview on `/create` or `/check` | Logged verbatim & verified tx `Finalized` on devnet (`docs/group-run.md`) |

*(Note: External tester #2, wallet `6LeK4j8M…`, also completed a verified Buy NO trade [`3Gi9S26C…`](https://explorer.solana.com/tx/3Gi9S26CswHCRfEkLx1Pbsz8A1nJe9bMNi8EarDKrqP65FT8RHWiFD6wwFoWkUhtkBPZbd4JgfpDJ8ZFmdMJmG5?cluster=devnet) on `2026-12-08T04:07:47Z` but provided no written feedback; logged in [docs/group-run.md](group-run.md).)*

---

## Detailed session notes

### Async External Test #1 — `2026-12-08T03:56:03Z`
- **Channel:** External Telegram group (admin permitted posting the project devnet invite)
- **Wallet:** `DKVE1481XxA9EariYj28FdyKCkTzEhHTu4DMY15DMX6d` (external, non-team)
- **Market:** `At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo` (`SOL/USD > $55.10 at 2026-12-16 00:00 UTC`)
- **Verified devnet tx:** [`1Tw3foA3MWxUuqsnBKYgB9PsTnP7m8L8rA5FrvzC8w8JTfAHfaaxQ89Gh3ADHfRXzkhAYvbjDoiEVDVgpqmERoq`](https://explorer.solana.com/tx/1Tw3foA3MWxUuqsnBKYgB9PsTnP7m8L8rA5FrvzC8w8JTfAHfaaxQ89Gh3ADHfRXzkhAYvbjDoiEVDVgpqmERoq?cluster=devnet) (`Finalized`, slot `530694416`, Buy YES: `3.00 mUSDC → 5.235322 YES`)
- **Verbatim response:** *"THE UI looks very cool and easy to navigate the fact i can even already see how to get test usdc and sol and i can't wait to use this on mainnet hopefully"*
- **Protocol coverage note:** Async trade test from `docs/group-run-invite.md`; full Q1–Q5 think-aloud interview (`/receipt`, `/create`, `/check`) not conducted.

### Async External Test #2 — `2026-12-08T04:25:17Z`
- **Channel:** External Telegram group (admin permitted posting the project devnet invite)
- **Wallet:** `DCMcLBiyQLD44kWCTTwiaTbVQrRTkY1sJdUCGJB2xVTW` (external, non-team)
- **Market:** `At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo` (`SOL/USD > $55.10 at 2026-12-16 00:00 UTC`)
- **Verified devnet tx:** [`25sGoqUsCc2W9M59kGZdTsJz9KqCqqwm4HoUqa3ruWs4Vge4SMD41u8ZTJBGCxa5kqSLYAbacuJavGLK5HJmSQLr`](https://explorer.solana.com/tx/25sGoqUsCc2W9M59kGZdTsJz9KqCqqwm4HoUqa3ruWs4Vge4SMD41u8ZTJBGCxa5kqSLYAbacuJavGLK5HJmSQLr?cluster=devnet) (`Finalized`, slot `530701719`, Buy NO: `5.00 mUSDC → 10.220157 NO`)
- **Verbatim response:** *"everything looks good and waiting to see the result and will share to few of my groups to help validate more later"*
- **Protocol coverage note:** Async trade test from `docs/group-run-invite.md`; full Q1–Q5 think-aloud interview (`/receipt`, `/create`, `/check`) not conducted.
