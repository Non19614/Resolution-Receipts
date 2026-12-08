# Real Group Run Log (`docs/group-run.md`)

> **Status: 3 external wallets traded on devnet (`At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo`, verified `2026-12-08 UTC`).**
> Invite prepared on `2026-12-08 UTC` in [docs/group-run-invite.md](group-run-invite.md) for open devnet market `At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo` (`SOL/USD > $55.10 at 2026-12-16 00:00 UTC`).
> Do not invent, simulate, or paraphrase hypothetical runs, wallets, or signatures here. Team-controlled wallets must never be logged as external.

## Open target market & team-wallet exclusion list

- **Target open market:** [`At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo`](https://resolution-trust.vercel.app/market/At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo) (`SOL/USD > $55.10 at 2026-12-16 00:00 UTC`; checked on devnet `2026-12-08 UTC`: `outcome = 0`, `resolved = false`, `9` total txs — `6` earlier team txs + `3` verified external wallet trades below across both YES and NO).
- **Source channel:** External Telegram group (group admin permitted posting the project invite from [docs/group-run-invite.md](group-run-invite.md) on `2026-12-08 UTC`; 3 non-team group members traded on devnet, 2 shared verbatim written feedback).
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
| 2 | `6LeK4j8MsXqSn2fdKFXBrPia8BdSedU61t2RsYTxExsX` | `At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo` | [`3Gi9S26CswHCRfEkLx1Pbsz8A1nJe9bMNi8EarDKrqP65FT8RHWiFD6wwFoWkUhtkBPZbd4JgfpDJ8ZFmdMJmG5`](https://explorer.solana.com/tx/3Gi9S26CswHCRfEkLx1Pbsz8A1nJe9bMNi8EarDKrqP65FT8RHWiFD6wwFoWkUhtkBPZbd4JgfpDJ8ZFmdMJmG5?cluster=devnet) | Buy **NO** — `4.00 mUSDC` → `8.811059 NO` (`pm_amm::swap`; pre `1000` → post `996 mUSDC`) | `2026-12-08T04:07:47Z` | `Finalized` (`Status: Ok`, slot `530697346`) |
| 3 | `DCMcLBiyQLD44kWCTTwiaTbVQrRTkY1sJdUCGJB2xVTW` | `At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo` | [`25sGoqUsCc2W9M59kGZdTsJz9KqCqqwm4HoUqa3ruWs4Vge4SMD41u8ZTJBGCxa5kqSLYAbacuJavGLK5HJmSQLr`](https://explorer.solana.com/tx/25sGoqUsCc2W9M59kGZdTsJz9KqCqqwm4HoUqa3ruWs4Vge4SMD41u8ZTJBGCxa5kqSLYAbacuJavGLK5HJmSQLr?cluster=devnet) | Buy **NO** — `5.00 mUSDC` → `10.220157 NO` (`pm_amm::swap`; pre `1000` → post `995 mUSDC`) | `2026-12-08T04:25:17Z` | `Finalized` (`Status: Ok`, slot `530701719`) |

### Verbatim external participant notes

- **Participant #1 (`DKVE1481…`, `2026-12-08 UTC`, market `At9vQNAe…`):**
  > "THE UI looks very cool and easy to navigate the fact i can even already see how to get test usdc and sol and i can't wait to use this on mainnet hopefully"
- **Participant #2 (`6LeK4j8M…`, `2026-12-08 UTC`, market `At9vQNAe…`):**
  - *No written feedback provided; shared devnet tx signature only.*
- **Participant #3 (`DCMcLBiy…`, `2026-12-08 UTC`, market `At9vQNAe…`):**
  > "everything looks good and waiting to see the result and will share to few of my groups to help validate more later"

## Verified external market creators

> **Status: 3 external wallets invited (`2026-12-08 UTC`, [docs/external-creator-invite.md](external-creator-invite.md)); 2 external creators created & funded markets on devnet (`8MiFxK8a…` and `26HWu8aN…`, verified `2026-12-08 UTC`).**
> Both creator wallets (`DKVE1481…`, `DCMcLBiy…`) are external Telegram group participants distinct from team wallets (`GM432sJm…`, `EvwEEKgC…`, `HN94h9hW…`) and distinct from automated `npm run e2e` throwaway wallets. All 4 create/deposit transactions confirmed `Finalized` via `solana confirm -v <sig> --url devnet`, and both markets pass keyless `RT_WALLET=/nonexistent npm run verify` (`VERIFIED`).

| # | External creator wallet | Market address & rule | Create tx (devnet) | Deposit tx (devnet) | Timestamp (UTC) | `solana confirm -v` | Railway keeper finalize tx & outcome |
|---|---|---|---|---|---|---|---|
| 1 | `DKVE1481XxA9EariYj28FdyKCkTzEhHTu4DMY15DMX6d` | [`8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z`](https://resolution-trust.vercel.app/receipt/8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z) (`SOL/USD > $60.44 at 2026-12-08T06:18Z`, `300s` window) | [`5NUarHE6…9B2M`](https://explorer.solana.com/tx/5NUarHE6cwEhkFojBhUVGxc316T639GPC9c1Tk9trnKkXrrdHSdWkiXNTGVRXFLHDWuh3mHNEgGuYvnt1WBS9B2M?cluster=devnet) | [`4TWi55aR…9qxA`](https://explorer.solana.com/tx/4TWi55aR9NoQR72X9Mq7bjtiMoGuMxLq73AnXGKe9RFatRbc9Uao9SwqeH5RxXsrh8XgerAnpag98dZ9kk6c9qxA?cluster=devnet) (`20 mUSDC`, `997 → 977`) | `2026-12-08T06:07:05Z` / `06:07:12Z` | Both `Finalized` | **NO (`MATCH`, `8/8` receipt API `verified: true`)** via Railway keeper `HN94h9hW…`: [submit](https://explorer.solana.com/tx/3kKwRbdHEmUDJrgy84qzSW7fFZnufzZ5Y29Ei3SvP3v5fadR7EM6eXNTNc7VPVi41stTvqTgNeP2ghcEQ5naVF17?cluster=devnet) (`06:18:05Z`, Pyth `$59.8158` at `06:18:00Z`), [finalize](https://explorer.solana.com/tx/4GKTWaeCAaUq2yk5x8rNuwSuh4dRqUWyozm8neTwXRQ8pUTjmjSrn4qvyJXZmv6k85q2BJokv4RF5WeG56tU84b4?cluster=devnet) (`06:24:10Z`, slot `530731424`) |
| 2 | `DCMcLBiyQLD44kWCTTwiaTbVQrRTkY1sJdUCGJB2xVTW` | [`26HWu8aNkUKZD1b9y8syoSoiVzgQ936ANhAXNrweg3Z4`](https://resolution-trust.vercel.app/market/26HWu8aNkUKZD1b9y8syoSoiVzgQ936ANhAXNrweg3Z4) (`SOL/USD > $59.79 at 2026-12-10T09:15Z`, `300s` window) | [`3nyMKznV…VLe7`](https://explorer.solana.com/tx/3nyMKznVd7Xt6z5fsa1c1Ce7krzxQdChgzV16NqwKvVuvEzMVG8wQLaGHfZ8vKwgTBFiTureeooSsgDsRf9JVLe7?cluster=devnet) | [`3s6Da6rR…EscX`](https://explorer.solana.com/tx/3s6Da6rRaVJnkYUVwdVDdaoR7AmTi1rvGpPh89Y5Xg42DJty4QVmKvLbJeDGV7GJyqYhhDPsNnt2aMMPMXnNEscX?cluster=devnet) (`20 mUSDC`, `995 → 975`) | `2026-12-08T06:11:11Z` / `06:11:21Z` | Both `Finalized` | _open until `2026-12-10T09:15Z`_ |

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
| 1 | `2026-12-08` | Telegram group (admin permitted posting invite; group size not recorded) | `At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo` | 3 external wallets (`DKVE1481…` YES, `6LeK4j8M…` NO, `DCMcLBiy…` NO; `12.00 mUSDC` total) | _not recorded_ | _open until `2026-12-16 00:00 UTC`_ | _open (pre-event receipt live)_ | None reported by testers; full Q1–Q4 debrief pending settlement |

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
