# Validation protocol (pre-registered)

Written on 5 Dec 2026 **after the freeze (`FREEZE.md`) and before** the validation set was drawn or any market in it was
scored. Anything in `docs/validation.md` that departs from this file says so explicitly under "Deviations".

**Question.** Does the frozen method v2 flag markets that were later disputed more often than markets that were not,
and does it do better than three naive baselines?

## 1. Population and labels

Polymarket markets from the committed raw sample (`data/polymarket-closed.jsonl.gz`, the same rows the v2 priors come from),
restricted to the days the priors used: end dates 2025-06-01 to 2026-11-30 (recorded history on at least 90% of the day's rows;
the last 3 days excluded because a dispute may still be pending).

- **Disputed (positive):** the market's UMA status history contains `disputed`.
- **Clean (negative):** the history contains `proposed` and never `disputed`.
- Markets with an empty rules text, or whose id Polymarket's API no longer returns, are dropped and counted.

## 2. Selection

All selections are deterministic: ordering is by `sha256("m3|" + id-or-event-id)` ascending, so anyone can redo them.

- **Positives:** every disputed market, keeping **at most 3 per Polymarket event** (`events[0].id`): the 3 lowest by hash.
  Reason: many markets of one event share the same rules text and the same dispute, and would otherwise count many times.
- **Controls (clean):** matched on end-date month, 3 controls per kept positive of that month, at most 3 per event, and never
  from an event that contains a disputed market. Reason: controls from the same period and from events that were not in dispute.
  Topic and market type are **not** matched (the API gives no usable category); that is a limitation, not a control.
- **Kalshi:** Kalshi publishes no dispute record. Positives are included only if (a) a primary or well-sourced public report
  documents a disputed or controversial resolution, (b) the ticker is identifiable and its rules text can be fetched from
  Kalshi's API, and (c) the source link is recorded. Otherwise Kalshi contributes **clean controls only**: settled markets
  with a rules text of at least 120 characters, at most 2 per series prefix, first 150 by hash. These can measure a false-alarm
  rate; they cannot measure detection. Kalshi controls are not representative of Kalshi markets (the listing is dominated by
  short contracts).

## 3. Split

By event, so no event is on both sides: a market is in the **held-out test set** if
`parseInt(sha256("m3-split-v1|" + eventId).slice(0, 8), 16) % 10 < 3`, else in the **development set**. The split is computed when
the set is built, before any market is scored. Kalshi markets use their series prefix in place of the event id.

- The **development set** may be read and scored to debug the pipeline and to describe the data. **No parameter, phrase, weight,
  threshold or mapping may be changed because of it.** v2 is frozen; a change is a new version, v3.
- The **held-out test set** is scored **once**, after the development run works. If a pipeline bug is found afterwards, the fix
  is applied to both sets, the test set is rescored, and the rerun is disclosed.

## 4. Inputs given to the scorer

Only what existed before the market resolved: venue, question, rules text (Polymarket's `description`), end date. **Not given:**
the market's own `umaResolutionStatuses` (that is the label), and nothing else from after the end date. `observedAt` is the end date.

**Known leaks, accepted and measured rather than hidden:**
1. The rules text was fetched after resolution. Polymarket can append clarifications to a rules text after a dispute. Markets
   whose text contains an edit marker (`update`, `updated`, `clarification`, `clarified`, `clarify`, `note:`, `edit:`) are flagged;
   the **sensitivity analysis** drops them.
2. The v2 venue-level dispute rate (0.78%) was computed from the same raw sample the positives come from. It is one constant for
   every Polymarket market, so it cannot separate markets; it only shifts all Polymarket scores equally.

## 5. Decision rule and metrics

A market is **flagged** if its score is at least **34** (the frozen "medium" band). Reported on the held-out test set, with 95%
confidence intervals from a bootstrap that resamples **events** (2,000 resamples, fixed seed):

- **Detection rate** = flagged positives / positives.
- **False-alarm rate** = flagged clean / clean.
- **Precision at the real base rate**: the set is enriched with disputed markets, so the sample precision is meaningless for use.
  Precision at the base rate π = 0.783% (the frozen priors figure) is `TPR·π / (TPR·π + FPR·(1 − π))`, with its interval from the
  same bootstrap.
- **AUC** (probability that a random disputed market scores higher than a random clean one; ties count half), and **detection at
  the flag rate of the baseline** where useful.
- **The misses, one by one:** every disputed test-set market the score did not flag, with question, link, score and the reason
  for each sub-score. Also every false alarm among the clean markets, to show what the score is reacting to.

## 6. Baselines (all from the frozen code and tables; none fitted)

- **B0, no score:** flags nothing. Detection 0, false alarms 0, precision undefined.
- **B1, keyword-only wording check:** flags a market if its rules text matches **at least one** of v2's 11 vague-wording patterns
  (`VAGUE_PHRASES`); its ranking score is the sum of those patterns' points. Nothing else (no dates, sources, venue).
- **B2, venue-only prior:** every market gets its venue's base risk (Polymarket: the frozen dispute and delay bases). Within one
  venue this is constant, so it either flags every market or none; both outcomes are reported.

## 7. What "beats a baseline" means (fixed in advance)

The score **beats** a baseline only if the paired event-bootstrap 95% interval of `AUC(score) − AUC(baseline)` on the held-out
test set **excludes 0 on the positive side**. A higher point estimate with an interval that includes 0 is reported as "no
demonstrated difference", and JUDGES.md claim 6 is worded and marked accordingly.

## 8. The headline number

One sentence, filled from the held-out test set and fixed in this form before results:
"On held-out past markets, the frozen score flags **D%** of disputed Polymarket markets and **F%** of clean ones; at the real
0.78% dispute rate, **P%** of its flags would be real disputes."

## 9. Other analyses, declared up front

Sensitivity analysis excluding edit-marker texts; results on the development set next to the test set; the score distribution
for positives and controls; Polymarket-only and Kalshi-only (false alarms) figures.

## 10. Amendments made before any market was scored (5 Dec 2026)

Both concern the Kalshi arm only, and were made after the Kalshi sample came out unusable and **before any Kalshi or Polymarket
market was scored**. The Polymarket arm is exactly as registered above.

- **A1. Kalshi controls.** The registered rule (first 150 by hash from the plain settled-markets listing) produced a sample of
  4: the listing is dominated by short contracts, and only 31 of 8,000 markets had a rules text of 120 characters or more.
  Replaced by the events listing with nested markets (`GET /events?status=settled&with_nested_markets=true`), same filters
  (rules text of at least 120 characters, at most 2 per series prefix, first 150 by hash), plus: the result must be `yes` or `no`
  (a normally settled market), and the two series of A2 are excluded. Result: 150 controls across 93 series.
- **A2. Kalshi positives.** Kalshi publishes no dispute record, but the protocol allowed documented cases. Searching found two,
  each confirmed by reading the article, not a snippet, and by the market's own record on Kalshi's API (`historical/markets`):
  **(1) the "Ali Khamenei out as Supreme Leader?" event**, whose markets open at the time settled at a price (`result: scalar`)
  after his death instead of yes or no ([The Hill, 5 Mar 2026](https://thehill.com/policy/technology/5769687-khamenei-ouster-market-controversy/amp));
  **(2) `KXPERFORMSUPERBOWLB-26-CAR`**, the Cardi B market in "Who will perform at the Big Game?", settled at $0.26 instead of
  yes or no, citing ambiguity over what counts as a performance
  ([Fortune, 11 Feb 2026](https://fortune.com/2026/02/11/did-cardi-b-perform-at-super-bowl-prop-bet-kalshi-polymarket/)).
  That is 2 events and 4 markets (at most 3 per event). Other reported Kalshi controversies were not identified to a ticker and
  checked, so they are **not** in the set. **Two events cannot give a rate**; they are reported as individual cases.
- **Consequence of the registered split:** by the event-hash split all 4 Kalshi positives fall in the **development** set, so the
  held-out Kalshi side has controls only (61) and can measure a false-alarm rate but not detection. The split is not redone.
- **Not a deviation, a note:** the Kalshi "positive" label (settled at a price after an ambiguity) is a different thing from the
  Polymarket label (a UMA dispute). They are never pooled into one rate.
