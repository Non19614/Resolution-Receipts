# Real Trader Feedback (`docs/user-check.md`)

> **Status: 0 real trader responses recorded yet.**
> Do not invent, simulate, or paraphrase hypothetical responses here. Only real feedback from real people who opened the app or ran the commands goes into this file, with the date, their background, and what actually happened.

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

| # | Date (UTC) | Trader background | Environment (browser / wallet) | Tasks completed | Key verbatim quote | Friction / bugs observed | Action taken |
|---|---|---|---|---|---|---|---|
| — | _none yet_ | — | — | — | — | — | — |

---

## Detailed session notes

_Append one dated section per real session below. Leave empty until a real trader completes a session._
