# Part 2: RUBRIC.md

Judging asks one question: could this be a real product people will actually use?

## Criterion 1: A real user and problem

- **R1.1** README opens with the cited resolution-dispute problem, each fact linked to its original source.
- **R1.2** Named users: the trader, the market creator, and the market-maker, each with a short story and a screen.
- **R1.3** A validation set: past markets known to have been disputed or resolved controversially, scored by the product, with results shown honestly, including where the score misses.
- **R1.4** A comparison against a naive baseline, for example a keyword-only ambiguity check or no score at all, with a measured result.

## Criterion 2: A working end-to-end demo

- **R2.1** Live scoring of real, currently open prediction markets from at least one live source, with refresh.
- **R2.2** A hosted URL a judge opens with no account and no setup.
- **R2.3** Create-a-market flow on Solana devnet with rules and sources hashed on-chain, a market scored, and later resolved.
- **R2.4** Wallet connect with Solflare for the create and view flows.
- **R2.5** Recorded demo video and a recorded run.

## Criterion 3: A reason it belongs on Solana

- **R3.1** On-chain commitment of the rules hash and sources hash before the event, with a program test that the rules cannot be changed afterward.
- **R3.2** Scores anchored on-chain so anyone can verify the score for a market matches the published method.
- **R3.3** Pyth oracle checks: freshness, publish-time window, confidence interval and feed match, surfaced as part of the score.
- **R3.4** pm-AMM for the demo markets' pricing, shown next to the risk score so a trader sees price and resolution risk together (sponsor bounty).
- **R3.5** Resolution check: after a market ends, the product recomputes the outcome from the committed rule and flags any mismatch.

## Criterion 4: Quality of execution

- **R4.1** Deterministic, documented scoring method with unit tests and golden vectors.
- **R4.2** Tests for the program: commit, no edit after commit, resolve-by-rule, mismatch flag.
- **R4.3** CI that runs the tests.
- **R4.4** Adversarial pass: try to game the score, spoof sources, edit rules after commit, replay stale oracle data. Record each attack and fix in docs/attacks.md.
- **R4.5** LIMITS.md that states what the score cannot know and what is devnet only.
- **R4.6** Clear separation of hackathon work from borrowed code and third-party data.

## Sponsor bounty: Best use of pm-AMM by PREDICT

- **B1** Demo markets created through the product are priced by pm-AMM.
- **B2** The UI shows pm-AMM price and resolution-risk score side by side, with a command that reproduces both.
- **B3** A README section explaining exactly how pm-AMM is used and what the score adds.
