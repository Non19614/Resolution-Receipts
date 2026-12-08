# Freeze: method v2 before validation

Fixed on 5 Dec 2026, **before any validation market was selected or scored**. Nothing below may change for the M3 validation.
`test/frozen-v2.test.ts` pins the hashes and the constants, so a change fails `npm test`.

| File | sha256 |
|---|---|
| `src/scoring/v2.ts` (the method, including every venue-to-points mapping and threshold) | `a3f855b2a4355dd5680aed666a3580c1fc8bce464a784f2c9b997a7748d251a5` |
| `data/priors-v2.json` (sourced Polymarket figures) | `ceeada5978b6755ee4d58cf62e99b489ed5efd1ef0c74e143798a2686fb6a89e` |
| `data/polymarket-closed.jsonl.gz` (raw source rows, omitted from public repo per API terms) | `3d72d862fb5e44db1f481f32d97af96c55837dcced9ad631477c1647cf0c0d56` |

Repository state at the freeze: commit `28c7bd16a62661d1187ef160c76159afb1a91b54` (local), plus this file and the test.

## What was and was not looked at before the freeze

- **Not looked at:** the rules text of any disputed market. The phrase list, the date patterns, the source rules, the weights
  and the oracle thresholds in v2 were written from general reasoning about ambiguous wording, and tested only on synthetic
  inputs and on live open markets (including a Fed-decision market and a Chainlink up/down market; one external venue was excluded because its API terms restrict storing and sharing data). None
  of those is in the validation set (they are open or recent; the set contains only resolved markets).
- **Looked at:** the Polymarket status history of 55,200 markets (ids, end dates, UMA statuses), because v2's venue-level
  dispute rate is computed from it. That rate is one constant for every Polymarket market, so it cannot separate one
  Polymarket market from another. It does use the same sample the validation positives are drawn from; see
  `docs/validation.md` for what that does and does not leak.
- **Mappings fixed before validation, and still unvalidated:** 5% disputed = maximum dispute risk, 168 h = maximum delay risk,
  80 points for a market already disputed once, the oracle thresholds, phrase points, equal weights, band cut-offs 34 and 67.
  Validation tests them as they are. If they fail, that is the result; the fix would be a **v3**, evaluated on a fresh
  held-out set, never a change to v2.
