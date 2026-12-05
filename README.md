# Resolution Trust

Know how a prediction market will resolve before you trade, and check afterward that it did.

> **Status: milestone M2, a real scoring method (CLI only, Solana devnet).** Method v2 is documented in
> [docs/method.md](docs/method.md), with sourced Polymarket figures where they exist and `n/a` where they do not.
> It has **not been validated yet** against past disputed markets (M3), and its risk-point conventions are choices, not
> measurements. See [LIMITS.md](LIMITS.md). The full README, with the cited problem, try-it-now and the measured number,
> comes in M7 ([MILESTONES.md](MILESTONES.md)).

## What it does so far

1. **Scores a live market** from Jupiter Prediction (Polymarket- and Kalshi-sourced events): a 0–100 resolution-risk score
   from five sub-scores (wording, sources, oracle, dispute history, settlement delay). A sub-score with no sourced data is
   shown as `n/a` with the reason and left out of the average. The output separates the **venue-level** part from the
   **market-specific** part and prints the input data used.
2. **Anchors the score on-chain** together with the sha256 of the exact inputs. The input snapshot is published in
   `docs/results/scores/`, so anyone can recompute it. **Method v1 is frozen**: its anchors keep verifying, and a v2 anchor sits
   beside a v1 anchor, never over it.
3. **Creates a devnet market with its rules committed first.** The Resolution Trust program stores the rules hash, the sources
   hash and a machine-checkable Pyth rule, then creates a **PREDICT pm-AMM** market through CPI with the program's PDA as the
   pm-AMM authority, so no person can resolve it by hand.
4. **Settles by the committed rule, and the earliest Pyth update wins.** Anyone submits fully verified in-window Pyth
   updates; the program keeps the earliest and refuses later ones; anyone finalizes after a short delay. A settler can no
   longer pick a price among several in-window updates, provided an honest party submits the earliest one
   ([what that assumption costs](docs/attacks.md#f-the-residual-exposure-demonstrated-suppress-the-earliest-update)).
   The CLI then recomputes the outcome from the committed rule and compares it with the record and pm-AMM.

## Commands (see [JUDGES.md](JUDGES.md) for expected output and evidence)

```bash
npm install
npm run score  -- POLY-3215008                 # v2 score + anchor (subject@v2) of a live Jupiter market
npm run score  -- POLY-3215008 --no-anchor --method 1   # the frozen v1 score of the same market
npm run market -- create --minutes 6           # devnet: commit rules, create pm-AMM market, add 50 mUSDC liquidity
npm run score  -- <PM_AMM_MARKET>              # score + anchor the devnet market, with its oracle checks
npm run quote  -- <PM_AMM_MARKET>              # pm-AMM price and risk score side by side
npm run verify -- <MARKET_ID>                  # recompute the anchored score with its own method version, re-hash rules/sources
npm run market -- resolve <PM_AMM_MARKET>      # watch the window, submit earliest evidence, finalize, check outcome vs rule
npm run trade  -- <PM_AMM_MARKET> yes|no 5     # buy on pm-AMM (3% max slippage vs SDK quote)
npm run rescore -- docs/results/scores/*/*.json  # offline: every snapshot, each with its own method version
npm run attack -- <name> <PM_AMM_MARKET>       # adversarial checks, see docs/attacks.md
npm test                                       # TS tests (frozen v1, golden vectors, priors) + program tests
```

The CLI signs with `~/.config/solana/id.json` on devnet. Override it with `RT_WALLET` and `RT_RPC_URL`.
**No wallet is needed to check our work:** without one, `score` prints but does not anchor, and `verify`, `quote` and
`market -- resolve` (on a settled market) are read-only.

Try it on:
- the **open demo market** `At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo` (earliest-wins rule, trading until 16 Dec 2026 00:00Z;
  three of its trades were seeded by us, see LIMITS.md §4): `npm run quote -- At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo`
- a **settled** market with the earliest-wins rule: `DYDg73yB4fBYuYFzXRmUXVuaQorWjCyTZLoLzvxV9zpY`
- a **legacy** market (created before M2, first-submitted-wins): `q3LeEonJyHv2KFWBwBC5s8zBbtFPp3K1kdhhaNxayHk`

`market create` tops up mUSDC from the pm-AMM hackathon faucet when needed.

## Deployed (devnet)

| | |
|---|---|
| Resolution Trust program | `GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP` (upgraded in M2 to add the evidence flow; legacy markets keep their rule) |
| PREDICT pm-AMM program | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| Pyth SOL/USD push account | `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE` |

## What is new vs borrowed

All code in this repo was written during the hackathon. It uses, without copying code from them:
the PREDICT pm-AMM program and `@pm-amm/sdk` (MIT, https://github.com/sparkfun-labs/pm-amm),
the Pyth receiver's `PriceUpdateV2` account layout, Jupiter Prediction's public API and Polymarket's Gamma API
(third-party market data; the Polymarket figures in `data/` were collected from it on 5 Dec 2026).
Anchor and the Solana libraries are standard dependencies.
