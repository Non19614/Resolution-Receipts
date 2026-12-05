# Superseded score snapshots

These two snapshots were scored on 5 Dec 2026 by an early M1 build of method v1. That build
had a date-regex bug: it did not recognise ISO datetimes such as `2026-12-05T15:31:00Z`, and
added +20 wording risk. The bug was fixed later the same day **without bumping the method
version**, so the current v1 code recomputes these inputs as 8, not 12
(`npm run rescore -- docs/results/scores-superseded/*/*.json` prints DIFF).

The on-chain anchor that pointed at `48c3c657…` was overwritten by a re-anchor under the
fixed code (see `docs/results/scores/rt_9YP6K8bg…/`), and that anchor verifies.
They are kept, not deleted, as the record of why method versions are frozen from M2 on:
any change to scoring logic gets a new version number, and old versions stay recomputable.
