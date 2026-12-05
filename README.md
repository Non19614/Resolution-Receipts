# Resolution Trust

Know how a prediction market will resolve before you trade, and check afterward that it did.

> **Status: milestone M3, validation (CLI only, Solana devnet).** The method was validated on held-out past markets and **the result is
> negative: the risk score does not separate disputed markets from clean ones.** Read [docs/validation.md](docs/validation.md) before
> relying on any score. The settlement and verification half of the product works and is verified end to end.
> The full README, with the cited problem and try-it-now, comes in M7 ([MILESTONES.md](MILESTONES.md)).

## The measured result

On held-out past Polymarket markets, the frozen v2 score flags **53%** of disputed markets (95% interval 39% to 68%) and **41%** of clean ones
(33% to 48%). At the real 0.78% dispute rate, **1.0%** of its flags would be real disputes (0.7% to 1.4%), against 0.78% for flagging every
market. Its ranking has an AUC of 0.54 (0.45 to 0.64), and a keyword-only check does as well. The score is also gameable by editing the
words (`docs/attacks.md` §I), and it flags every Kalshi market. Method, set, protocol (pre-registered), every miss one by one, and what the
score cannot detect: [docs/validation.md](docs/validation.md). Nothing was tuned after seeing results; one data bug was found and disclosed.

## What works

1. **Settles by the committed rule, and anyone can check it.** The Resolution Trust program stores a market's rules hash, sources hash and a
   machine-checkable Pyth rule *before* the event, creates the **PREDICT pm-AMM** market with its own PDA as authority (so no person can resolve
   it by hand), and settles from fully verified Pyth updates: the **earliest in-window update wins**, a later one is refused, anyone finalizes.
   `npm run market -- resolve` and `npm run verify` recompute the outcome and the committed hashes from the chain.
2. **A public keeper settles markets automatically** (`npm run keeper`, [docs/keeper.md](docs/keeper.md)). It needs no key but a funded devnet
   wallet for fees. The one assumption: at least one honest watcher submits the earliest update. We do not host a keeper with an uptime guarantee.
3. **Scores are anchored on-chain** with the hash of the exact inputs; the snapshot is published, so anyone recomputes it. Method v1 is frozen and
   its anchors keep verifying; v2 anchors sit beside them.
4. **The score itself** (`npm run score`): five sub-scores, `n/a` where there is no sourced data, the venue-level and market-specific parts
   separately, the oracle checks and the input data used. See the result above for what it is worth.

## Try it, starting from a market that is already resolved

Primary evidence: a market **settled by the keeper alone** (no command run by hand), scored and anchored before its event.

```bash
npm install
npm run verify -- ALbZFindpno8ozKbZqN9cnGAmsGgAJgynnEf2FNnGWUe          # anchored score recomputes; committed rules re-hash
npm run market -- resolve ALbZFindpno8ozKbZqN9cnGAmsGgAJgynnEf2FNnGWUe # outcome recomputed from the committed rule matches settlement
npm run quote -- ALbZFindpno8ozKbZqN9cnGAmsGgAJgynnEf2FNnGWUe          # settled payout next to the risk score
npm run validate -- --baseline                                           # the validation, offline, no keys
```

All four need no wallet and no key. Also: a market settled through the earliest-wins flow from a clean copy (`DYDg73yB4fBYuYFzXRmUXVuaQorWjCyTZLoLzvxV9zpY`),
a legacy market created before M2 (`q3LeEonJyHv2KFWBwBC5s8zBbtFPp3K1kdhhaNxayHk`), and two **open** demo markets that end on 16 Dec 2026 at 00:00Z
(`At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo`, earliest-wins, three of its trades seeded by us, see LIMITS.md §4; and the legacy `6VTtK86WBacnYka41zrhAkMx6JFJFWLoUpERAW1A2DN5`).
**Each open market needs a keeper running at its event time, or it gets stuck.**

## Commands (see [JUDGES.md](JUDGES.md) for expected output and evidence)

```bash
npm run score  -- POLY-3215008                 # v2 score + anchor (subject@v2) of a live Jupiter market
npm run score  -- POLY-3215008 --no-anchor --method 1   # the frozen v1 score of the same market
npm run market -- create --minutes 6           # devnet: commit rules, create pm-AMM market, add 50 mUSDC liquidity
npm run keeper                                 # settle every market: submit the earliest update, finalize (docs/keeper.md)
npm run market -- resolve <PM_AMM_MARKET>      # the same, for one market, then check outcome vs rule
npm run validate [-- --baseline]               # frozen v2 on the committed validation set, offline (docs/validation.md)
npm run verify -- <MARKET_ID>                  # recompute the anchored score with its own method version, re-hash rules/sources
npm run quote  -- <PM_AMM_MARKET>              # pm-AMM price and risk score side by side
npm run trade  -- <PM_AMM_MARKET> yes|no 5     # buy on pm-AMM (3% max slippage vs SDK quote)
npm run rescore -- docs/results/scores/*/*.json  # offline: every snapshot, each with its own method version
npm run attack -- <name> <PM_AMM_MARKET>       # adversarial checks, see docs/attacks.md
npm test                                       # frozen-method pins, 25 golden vectors, the validation-set audit, statistics, program tests
```

The CLI signs with `~/.config/solana/id.json` on devnet. Override it with `RT_WALLET` and `RT_RPC_URL`. **Nothing here needs a Hermes key or any other key.**
Without a wallet, `score` prints but does not anchor, and `verify`, `quote`, `validate` and `market -- resolve` (on a settled market) are read-only.

## Deployed (devnet)

| | |
|---|---|
| Resolution Trust program | `GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP` (upgraded in M2 to add the evidence flow; legacy markets keep their rule) |
| PREDICT pm-AMM program | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| Pyth SOL/USD push account | `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE` |

## What is new vs borrowed

All code in this repo was written during the hackathon. It uses, without copying code from them:
the PREDICT pm-AMM program and `@pm-amm/sdk` (MIT, https://github.com/sparkfun-labs/pm-amm),
the Pyth receiver's `PriceUpdateV2` account layout, Jupiter Prediction's public API, Polymarket's Gamma API and Kalshi's public API
(third-party market data; the Polymarket figures and the validation set in `data/` were collected from them on 5 Dec 2026, rules texts included, and kept
so the validation reruns offline). Anchor and the Solana libraries are standard dependencies.
