# Demo Video Script (2:30 — Resolution Receipts)

**Target length:** 2 minutes 30 seconds (~360 words at natural speaking pace).  
**Format:** Screen recording on live <https://resolution-trust.vercel.app/> (desktop `1280px` + mobile `390px` inset or quick switch) + terminal for keyless CLI verification. No claims beyond verified devnet txs and `npm run bench`.

---

## 0:00 – 0:20 | The Scene & The Ticket Sentence (First 20 Seconds)

**Visual:** Open a live market page on <https://resolution-trust.vercel.app/market/At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo>, cursor over the **Plain-Language Ticket** box (`#trade-ticket`) showing live YES and NO payout sentences. *(Recording check: verify the live `#ticket-yes` payout on `/market/At9vQNAe…` immediately before recording and read the exact on-screen number so audio and screen match 1:1.)*

**Narration:**
> Picture a trading group running a weekly pool: *"Will SOL close above $60 at 5 pm Friday?"* *(Illustrative scenario, not a real event.)* At 5:01, two members post screenshots from two exchanges — one above, one below — and someone accuses the admin of picking the one he wanted.
>
> Here is the fix, right on the ticket: *"Costs 2.00 mUSDC. Pays 3.85 mUSDC if SOL/USD is above $55.10 at 2026-12-16 00:00 UTC. The rule was sealed on-chain before anyone traded."*

---

## 0:20 – 1:20 | The 60-Second Flow (Create → Share → Trade → Keeper Settles)

**Visual:**
- `0:20–0:35`: Click **Create** (`/create`), pick `SOL/USD`, strike, UTC time. Show the live **Rule-Hash Seal Preview** (`#rules-hash`, `SEALED · PRE-EVENT` stamp) updating before any wallet signs.
- `0:35–0:50`: Open a live market (`/market/At9vQNAe…`), point to the **Before your first buy — void warning** callout, live pm-AMM implied probability (`50.19%` YES / `49.81%` NO across 7 on-chain swaps: 3 builder, 1 team Solflare, and 3 external wallets per `docs/group-run.md` — run `npm run quote -- At9vQNAe…` right before recording if the live number moves), and type an amount to watch the YES/NO ticket payouts recalculate live. Click **Share** (`#share-market-btn`) and show the Telegram/Discord/X preview card.
- `0:50–1:05`: Show a completed buy + sell + claim lifecycle (point to verified devnet market `HQN61GvP…` where YES was bought, sold for `0.480822 mUSDC`, settled YES by the Railway keeper, and claimed 1:1 for `+4.385606 mUSDC`), and flash the two externally created markets on `/markets` (`8MiFxK8a…` by `DKVE1481…`, settled NO end-to-end by the Railway keeper, and `26HWu8aN…` by `DCMcLBiy…`, currently open).
- `1:05–1:20`: Switch briefly to `/status` showing the live **Keeper Heartbeat** ECG trace, `FROZEN · NONE` program authority stamp (`Authority: none`), and live Pyth devnet feeds (`SOL`, `BTC`, `ETH`, `XAU` settled end-to-end).

**Narration:**
> Polymarket and Kalshi serve public, curated markets — not a group's own private pool with a rule locked before anyone joins.
>
> On `/create`, you pick one of six Pyth feeds, a strike, and a UTC minute. Before you sign, the app shows the exact rules text and SHA-256 hashes that lock on Solana. Our program PDA owns the PREDICT pm-AMM resolution authority, and our program's upgrade authority is permanently frozen — `Authority: none`. No creator, admin, or anyone else can set the price or resolve by hand.
>
> Press **Share** to drop the link in Telegram, Discord, or X with a live preview card. Members read the pre-buy void warning, see exact YES, NO, or sell payouts straight from accrued pm-AMM reserves, and trade — on devnet, three external wallets traded both YES and NO on `At9vQNAe…`, and two external creators launched and funded their own markets (`8MiFxK8a…` by `DKVE1481…`, settled end-to-end by the Railway keeper, and `26HWu8aN…` by `DCMcLBiy…`, open). After the event time, our permissionless Railway keeper submits the earliest valid in-window Pyth update and finalizes after a 60-second correction delay.

---

## 1:20 – 1:55 | Recomputing the Receipt Without Trusting Us

**Visual:**
- `1:20–1:40`: Open <https://resolution-trust.vercel.app/receipt/8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z> (created and funded by external wallet `DKVE1481…`, settled NO end-to-end by the Railway keeper). Watch the `VERIFIED · NO` stamp and the 8-row check ledger (`All 8 checks pass`). Briefly note <https://resolution-trust.vercel.app/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr> as the real-Solflare extension pass example.
- `1:40–1:55`: Click **Receipt JSON API ↗** (`/api/receipt/8MiFxK8a…`) showing live `verified: true` (`8/8` checks) JSON, then switch to a terminal and run keyless `RT_WALLET=/nonexistent npm run verify -- 8MiFxK8a…` (`VERIFIED`) and `npm run market -- resolve 8MiFxK8a…` (`MATCH`).

**Narration:**
> Anyone can audit the result without a wallet or API key. On the receipt page, all eight checks recompute straight from Solana devnet accounts — commitment time, rebuilt rules and sources hashes, PDA authority, window, and earliest-recorded update.
>
> Other apps can read the same checks over `GET /api/receipt/<market>`, or ignore our servers completely and run keyless `verify` and `resolve` from a fresh clone.

---

## 1:55 – 2:20 | The Attack Bench — Including What Gets Through

**Visual:** Open `/bench` (and show `npm run bench` output). Highlight `68 of 103 refused`, `10 flagged`, `18 handled`, and scroll slowly over the top section listing the **4 misses (`G05`, `N01`, `N04`, `N06`)** and **3 watcher-dependent cases (`N02`, `N03`, `N05`)** first.

**Narration:**
> Instead of claiming perfection, we wrote an offline local LiteSVM attack bench: 103 scripted variants across 13 attack classes against the compiled binaries. 68 are refused on-chain, 10 are flagged by recomputation, and 18 are controls — and we put the bad news first: 4 attacks are missed and 3 depend on an honest watcher. In particular, attack `N01`: if no honest watcher submits the earliest in-window Pyth update, an attacker can settle from a later in-window update and the receipt cannot tell. The keeper that satisfies this assumption is live on Railway; here is its wallet (`HN94h9hW…`) and a settlement tx — it carries no uptime SLA, and `N01` remains a structural property of on-chain earliest-wins.

---

## 2:20 – 2:35 | Honest Limits & Close

**Visual:** Show the voided LP-return receipt (`/receipt/6FobgN7B…`) and the home page on a `390px` mobile frame (installable web app).

**Narration:**
> What if no Pyth update arrives at all? After a 60-second grace period, anyone can call `void_market` so LPs reclaim matched pairs — `9.999999` of `10` mUSDC verified on devnet — though single-side holders may lose their funds because third-party pm-AMM has no single-side void refund.
>
> This is Solana devnet only, unaudited, scoped to above-or-below price rules at a fixed UTC time, and no one outside the team has completed a full 15-minute think-aloud session yet. Everything you just saw is live at `resolution-trust.vercel.app` and reproducible from a fresh clone.
