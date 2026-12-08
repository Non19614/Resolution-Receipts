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

---

## Second keeper (independent watcher setup & log)

Running a second keeper on a separate machine, separate wallet, and separate Solana RPC endpoint reduces single-host and single-RPC outage risk. **Honest limit:** two independent keepers reduce the probability of missing an update, while attack `N01` remains a structural property of on-chain earliest-wins (if every keeper is offline during a window, an attacker can still choose among real in-window updates).

### Exact steps to run an independent second keeper

1. **Clone and install on a second host** (e.g., a second cloud VM, Render/Fly.io worker, or local machine with Node `>=20.20.0`):
   ```bash
   git clone https://github.com/Non19614/Resolution-Receipts.git
   cd Resolution-Receipts
   npm ci
   ```
2. **Create a dedicated devnet keypair** (never reuse the primary Railway keeper key or builder wallet; never commit the keypair):
   ```bash
   solana-keygen new --no-bip39-passphrase -o ~/.config/solana/second-keeper.json
   solana-keygen pubkey ~/.config/solana/second-keeper.json
   ```
3. **Fund with devnet SOL** (transaction fees only — `0.2–0.5 SOL` from <https://faucet.solana.com/> covers hundreds of submissions).
4. **Point at a distinct devnet RPC** (e.g., Helius/QuickNode/Alchemy devnet endpoint in `RT_RPC_URL`, with `RT_RPC_FALLBACK=https://api.devnet.solana.com`):
   ```bash
   RT_WALLET=~/.config/solana/second-keeper.json \
   RT_RPC_URL="https://api.devnet.solana.com" \
   npm run keeper -- --interval 2 --discover 15 --log second-keeper.jsonl
   ```
   *(Optional: add its public key — never the secret — to `config/keepers.json` so `/status` and `/audit` attribute its settlements to `keeper` rather than `other`.)*
5. **Verify attribution on-chain:** when the second keeper submits or finalizes a market, confirm the transaction with `solana confirm -v <TX_SIG> --url devnet` and run keyless `RT_WALLET=/nonexistent npm run market -- resolve <MARKET>` to verify `settled by <SECOND_KEEPER_PUBKEY>` and `MATCH`.

### Second-keeper settlement log

> **Status: 0 second-keeper devnet settlements recorded yet.**
> Log settler attribution here **only** from real Solana devnet transactions confirmed on-chain. Do not fabricate or pre-fill entries.

| # | Date (UTC) | Second keeper pubkey | Host / RPC | Market address | Action (`submit` / `finalize` / `void`) | Devnet tx signature | `solana confirm -v` & `resolve` check |
|---|---|---|---|---|---|---|---|
| — | _none yet_ | — | — | — | — | — | — |
