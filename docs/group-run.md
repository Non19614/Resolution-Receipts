# Real Group Run Log (`docs/group-run.md`)

> **Status: 1 external wallet traded on devnet (`At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo`, verified `2026-12-08 UTC`).**
> Invite prepared on `2026-12-08 UTC` in [docs/group-run-invite.md](group-run-invite.md) for open devnet market `At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo` (`SOL/USD > $55.10 at 2026-12-16 00:00 UTC`).
> Do not invent, simulate, or paraphrase hypothetical runs, wallets, or signatures here. Team-controlled wallets must never be logged as external.

## Open target market & team-wallet exclusion list

- **Target open market:** [`At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo`](https://resolution-trust.vercel.app/market/At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo) (`SOL/USD > $55.10 at 2026-12-16 00:00 UTC`; checked on devnet `2026-12-08 UTC`: `outcome = 0`, `resolved = false`, `7` total txs — `6` team txs + `1` verified external wallet trade below).
- **One-page invite:** [docs/group-run-invite.md](group-run-invite.md)
- **Known team wallets (excluded — never count as external):**
  - `GM432sJmbdsrr4nDFKtPVQeoE7Xss6vXLKmS4hz2iYGM` — builder wallet (5 creator/seed/demo txs on `At9vQNAe…`, **team**)
  - `EvwEEKgCE6VTohrBnGgB3PWw32LqsQ8FXXjCT1S5TrN` — team desktop Solflare wallet (`2WGmZFt4Gu7WumrVFZEB8cCgyg6fX573NQwT7BdxoG87eZhRwdsRovvqsJtP6PSRhTdsgh3D8cj6bYFFXqA7jNGZ` on `2026-12-06T23:30:17Z`, **team**)
  - `HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6` — always-on Railway keeper wallet (**team**)

## Verified external wallet trades

*Every row requires a non-team wallet address, a live Solana devnet tx signature, and `solana confirm -v <sig> --url devnet` confirmation.*

| # | External wallet | Market address | Devnet tx signature | Side & amount | Timestamp (UTC) | `solana confirm -v` status |
|---|---|---|---|---|---|---|
| 1 | `DKVE1481XxA9EariYj28FdyKCkTzEhHTu4DMY15DMX6d` | `At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo` | [`1Tw3foA3MWxUuqsnBKYgB9PsTnP7m8L8rA5FrvzC8w8JTfAHfaaxQ89Gh3ADHfRXzkhAYvbjDoiEVDVgpqmERoq`](https://explorer.solana.com/tx/1Tw3foA3MWxUuqsnBKYgB9PsTnP7m8L8rA5FrvzC8w8JTfAHfaaxQ89Gh3ADHfRXzkhAYvbjDoiEVDVgpqmERoq?cluster=devnet) | Buy **YES** — `3.00 mUSDC` → `5.235322 YES` (`pm_amm::swap`; pre `1000` → post `997 mUSDC`) | `2026-12-08T03:56:03Z` | `Finalized` (`Status: Ok`, slot `530694416`) |

### Verbatim external participant notes

- **Participant #1 (`DKVE1481…`, `2026-12-08 UTC`, market `At9vQNAe…`):**
  > "THE UI looks very cool and easy to navigate the fact i can even already see how to get test usdc and sol and i can't wait to use this on mainnet hopefully"

## Purpose

Validate the core chat-group loop end to end with real people (not the builder testing alone):

1. Does a group link posted in Telegram, Discord, or X unfurl clearly enough for members to understand the question and odds before clicking?
2. Can group members open the link (especially on a `390px` phone screen), understand the plain-language ticket sentence (`Costs X mUSDC. Pays Y mUSDC if ...`) and the void warning, and place a trade on devnet without hand-holding?
3. When the clock hits the settlement minute, does the market settle from the committed Pyth feed without the group admin picking a screenshot, and do members accept the `/receipt/<market>` link as proof?

---

## Protocol (one market, one real group, ~15–20 minutes)

### Step 1 — Create and post the link (host / admin, ~2 min)
1. Open `https://resolution-trust.vercel.app/create` and create a market from one of the six wired Pyth feeds (SOL/USD, BTC/USD, ETH/USD, JUP/USD, BONK/USD, or WIF/USD) with an `end_ts` **15–30 minutes in the future** so members have time to join.
2. Note the market address, creation transaction, committed `rules_hash`, and initial liquidity.
3. Click **Share** on `/market/<address>` to copy the URL and paste it directly into the group chat.
4. **Do not pre-explain the UI.** Record whether the chat app unfurled the Open Graph / Twitter card preview cleanly (screenshot or short note).

### Step 2 — Members open, read the ticket, and trade (~10 min)
Ask at least 2 group members to open the link on their own device (phone preferred; note browser + wallet or devnet wallet used):
1. Ask them to read the ticket sentence before entering an amount: *"In your own words, what are you paying and what makes it pay out?"*
2. Have them enter an amount, check the updated YES/NO ticket sentences and the single-side void warning, and place at least one buy (and optionally a sell before close).
3. Log every hesitation, wallet/faucet hiccup, mobile layout issue, or error message verbatim. Do not smooth over failures.

### Step 3 — Automatic settlement and receipt check (~3 min after `end_ts`)
1. Let the always-on keeper submit the earliest verified in-window Pyth update and finalize (takes `~60s` after the first in-window update for the finalize delay). If testing keyless resolution, have any member click **Resolve**.
2. Click **Share** on `/receipt/<address>` and drop the receipt link back in the group chat.
3. Have winning traders click **Claim winnings** and verify the mUSDC payout in their wallet.
4. Ask the group to inspect the recomputed checks on `/receipt/<address>` (and optionally run `curl https://resolution-trust.vercel.app/api/receipt/<address>`).

### Step 4 — Verbatim debrief (4 short questions)
Record exact answers from participants (no edits, no cherry-picking):
- **Q1 (Link & ticket):** Did the chat preview and plain-language ticket sentence make the bet clear before you clicked Buy?
- **Q2 (Friction):** Where did you get stuck or drop off (phone viewport, Add to Home Screen, Solflare/devnet setup, mUSDC faucet, waiting for settlement)?
- **Q3 (Discretion & receipt):** Did the receipt prove the admin couldn't pick a different price or time? What would you still double-check?
- **Q4 (Real money):** What is the #1 blocker that would stop this group from running its weekly pool here with real USDC?

---

## Summary of recorded runs

| Run # | Date (UTC) | Chat channel & group size | Market address | Traders participated | Preview unfurled? | Settled via | Outcome & receipt verified? | Biggest blocker observed |
|---|---|---|---|---|---|---|---|---|
| — | _none yet_ | — | — | — | — | — | — | — |

---

## Run log template (copy and fill after a real run)

```markdown
### Run #1 — YYYY-MM-DD HH:MM UTC

- **Group & channel:** (e.g., Telegram trading chat, N active participants)
- **Devices & wallets used:** (e.g., iPhone Safari + Solflare mobile, Chrome desktop + Solflare)
- **Market address:** `<pubkey>`
- **Question & strike:** (e.g., `SOL/USD > $XX.XX at YYYY-MM-DD HH:MM UTC`)
- **Committed `rules_hash`:** `<hex>`
- **Link preview check:** (Did Telegram / Discord / X unfurl title, odds, and rule hash? Yes / No + note)

#### On-chain transactions (Solana devnet)
- **Create + seed LP:** `<explorer tx link>`
- **Member trades (buy / sell):**
  - Member A: `<explorer tx link>` (side, mUSDC, shares)
  - Member B: `<explorer tx link>` (side, mUSDC, shares)
- **Evidence submit / finalize:** `<explorer tx link>` (keeper or member?)
- **Claims:** `<explorer tx link>`
- **Receipt URL:** `https://resolution-trust.vercel.app/receipt/<pubkey>` (`verified: true/false`, checks passed `X/Y`)

#### What actually happened (chronological, unedited)
- (Paste timestamps, observations, and exact error messages if anything failed.)

#### Verbatim participant answers
- **Q1 (Link & ticket):**
- **Q2 (Friction):**
- **Q3 (Discretion & receipt):**
- **Q4 (Real money):**

#### Follow-up actions
- (Bugs filed, UX changes made, or limits added to `LIMITS.md`.)
```
