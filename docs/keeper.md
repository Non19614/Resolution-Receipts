# The public keeper

`npm run keeper` is the **one honest watcher** that the earliest-wins settlement rule needs. It finds every unresolved Resolution Trust
market on devnet, submits the first valid in-window Pyth update it sees, and finalizes the market once the window and the 60 s finalize
delay have passed. For markets created before M2 it resolves with the first valid in-window update, which is their committed rule.

```bash
npm install
npm run keeper                      # needs a funded devnet wallet at ~/.config/solana/id.json (RT_WALLET to change)
npm run keeper -- --dry-run         # log what it would do, send nothing
npm run keeper -- --log keeper.jsonl --interval 2 --discover 15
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

- It re-discovers markets every 15 s (`getProgramAccounts` for the program's records) and polls the feed every 2 s only while some market is inside its window.
- A refused submission (for example `NotEarlier`) is logged and not retried for 10 s, so it cannot spam the chain.
- A market with no valid in-window update is reported once as `stuck` and then left alone: there is no void path yet (M5).
- The decision logic is a pure function (`src/keeper.ts`) with unit tests for every case (`test/keeper.test.ts`).
