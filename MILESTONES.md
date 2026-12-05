# Part 4: Milestones

Each milestone is independently demoable. M1 is a thin end-to-end slice touching every integration, even if crude. After each milestone: run the JUDGES.md commands, attack your own work and list the gaps, update LIMITS.md.

## M1: Thin end-to-end slice

One live market from a live source gets a crude score. One devnet market is created with its rules hash committed, priced by pm-AMM, scored, anchored on-chain, and resolved by rule. CLI only.

Demo: three commands (score, create, resolve) with transaction links. Covers: R2.1, R2.3, R3.1, R3.2, R3.4, R3.5. Claims 2, 7, 9, 11, 13.

## M2: Real scoring method

Full five-part score: wording ambiguity, sources, oracle freshness and window, resolution-method dispute history, settlement delay. Documented method, unit tests, golden vectors.

Demo: score breakdown for any live market with the inputs shown. Covers: R4.1, R3.3. Claims 3, 10.

## M3: Validation and the headline number

Build the validation set of past disputed and clean markets with sources for each. Score them, compare to the naive baseline, publish hits, misses and false alarms.

Demo: npm run validate prints the table and the headline number. Covers: R1.3, R1.4. Claims 5, 6.

## M4: Web app and hosting

Hosted URL with live market list, score breakdowns, the side-by-side pm-AMM price and score, Solflare connect, and create-a-market flow. No account needed to view.

Demo: a judge opens the URL and reads a live market's score in under a minute. Covers: R2.2, R2.4, B2. Claims 4, 14.

## M5: Evidence trail and program hardening

Sources and rules hashed and committed before the event, no-edit test, resolve-by-rule, mismatch flag. Only ships if real.

Demo: edit attempt fails on-chain, wrong outcome is flagged. Covers: R3.1, R3.5, R4.2. Claims 8, 12.

## M6: Adversarial pass and CI

Try to game the score, spoof sources, edit rules after commit, replay stale oracle data. Record attacks and fixes. CI running all tests.

Demo: docs/attacks.md and a green CI run. Covers: R4.3, R4.4. Claims 15, 16.

## M7: Proof, framing and polish

README rewritten around the cited problem, then try-it-now, then the headline number. Sources file, demo video, recorded run, LIMITS.md, what-is-new section.

Demo: the README top to bottom with every claim backed by a command. Covers: R1.1, R1.2, R2.5, R4.5, R4.6. Claim 1.
