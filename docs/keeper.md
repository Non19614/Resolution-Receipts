# The public keeper

`npm run keeper` is the **one honest watcher** that the earliest-wins settlement rule needs. It finds every unresolved Resolution Trust
market on devnet, submits the first valid in-window Pyth update it sees, finalizes the market once the window and the 60 s finalize
delay have passed, and voids markets that received no valid in-window update once the 60 s void delay passes (unless `--no-void` is set).
For legacy markets created before M2 it resolves with the first valid in-window update, or voids them after the void delay.

```bash
npm install
npm run keeper                      # needs a funded devnet wallet at ~/.config/solana/id.json (RT_WALLET to change)
npm run keeper -- --dry-run         # log what it would do, send nothing
npm run keeper -- --log keeper.jsonl --interval 2 --discover 15
npm run keeper -- --no-void         # disable automatic void_market on timed-out markets
npm run keeper -- --only <PM_AMM_MARKET>
```

## What it needs, and what it does not

- **A funded devnet wallet**, for transaction fees only (a few thousand lamports per submission). It holds no authority over any market.
- **No Hermes key, no API key, no account anywhere.** It reads the Pyth push account on Solana, nothing else. Nothing in this repository's
  verifiable commands needs a key.
- **No trust.** The program does not trust the keeper. A later update can never replace an earlier one (`NotEarlier`), `finalize` reads only what was
  recorded, and anyone can run a keeper, so a keeper cannot make a market resolve any other way than its committed rule. The worst a
  keeper can do is nothing.

## The assumption it exists for

Earliest wins keeps the earliest update **that someone submitted**. The devnet feed pushes about every 40 s and the push account holds only
the latest update, so the first in-window update must be submitted within about 40 s of its push. **If no honest watcher does, whoever submits a
later update decides the market.** This was demonstrated on devnet (`docs/attacks.md` §F). So the guarantee is:

> If at least one honest watcher submits the earliest in-window update, no one can choose among the in-window prices.

A keeper is the way to have that watcher. Anyone can run one, and running more than one costs nothing.

## What we run, and what we do not promise

We ran a keeper for the evidence in `docs/results/m3/keeper/` (a market created and then settled by the keeper alone, with no `market resolve`
command run by hand). **We do not host a keeper with any uptime guarantee.** Markets nobody settles inside their window cannot be settled
(`LIMITS.md` §6), so a market's safety depends on someone running a keeper at its event time. The two open demo markets end on 16 Dec 2026 at 00:00Z
and need one running then.

## Behaviour worth knowing

- **Reliability & RPC failover:** set `RT_RPC_URL` to a dedicated devnet RPC (Helius, QuickNode, Alchemy, etc.) and optionally `RT_RPC_FALLBACK` (defaults to `https://api.devnet.solana.com` in `deploy/run-keeper.sh`). Transient RPC errors trigger automatic retries and failover; query strings / credentials in RPC URLs are redacted from all logs.
- **Wider default settlement window & feed cadences:** newly created `SOL/USD`, `BTC/USD`, and `ETH/USD` markets default to a **300 s** (5-minute) settlement window (`--window 300`), covering ~7–8 devnet Pyth pushes instead of 2–3. `XAU/USD` pushes every ~35–38 s while gold markets are open (settled end-to-end on `BnKzrA4c…` with a `300 s` window) and pauses during commodity market weekend closures; earlier observations of ~30–45 min were during closure or devnet feed pauses. `JUP/USD` and `PYTH/USD` push more slowly (~30–45 min on devnet) and default to `3600 s`.
- It re-discovers markets every 15 s (`getProgramAccounts` for the program's records) and polls the feed every 2 s only while some market is inside its submission window.
- A refused submission (for example `NotEarlier`) is logged and not retried for 10 s, so it cannot spam the chain.
- A market with no valid in-window update is automatically voided on-chain via `void_market` once `end_ts + window_secs + 60` passes (unless `--no-void` is set), releasing pm-AMM pool reserves so LPs can reclaim matched liquidity.
- The decision logic is a pure function (`src/keeper.ts`) with unit tests for every case (`test/keeper.test.ts`).
