# Validation of the frozen scoring method

**Result, stated first: the frozen v2 score does not separate disputed markets from clean ones, and it does not beat the naive
baselines.** On held-out past Polymarket markets it flags 53% of disputed markets and 41% of clean
ones, and its ranking has an AUC of 0.54 (95% interval 0.45 to 0.64, which includes 0.5, a coin flip). A keyword-only
check does as well. This is the honest state of the method; `docs/validation/PROTOCOL.md` fixed how it would be judged before anything was scored.

> **On held-out past markets, the frozen score flags 53% of disputed Polymarket markets (95% 39% to 68%) and 41% of clean ones (95% 33% to 48%); at the real 0.78% dispute rate, 1.0% of its flags would be real disputes (95% 0.7% to 1.4%).**

For scale: flagging every market gives a precision of 0.78% at that base rate, the base rate itself. A flag from this score raises the
chance that a market is disputed from 0.78% to about 1.0%, and the interval (0.7% to 1.4%) does not rule out no change.

## 1. The set, and how each market was selected

`data/validation/` (committed, so `npm run validate` is offline and keyless); `data/validation/manifest.json` records every count and drop.
Every selection rule is re-applied to the committed rows by `test/validation-set.test.ts`. Every row carries its rules text, its label, a
source link and how it was selected.

| | Disputed | Clean | Notes |
|---|---|---|---|
| **Polymarket** (948 distinct markets, 820 events) | 237 | 711 | Label: Polymarket's own UMA status history contains `disputed` / never does. Disputed = every disputed market in the raw sample, at most 3 per event; clean = 3 per disputed market, matched on end-date month, never from an event that contains a dispute |
| held-out test split | 73 | 209 | Split by event hash, fixed when the set was built |
| development split | 164 | 502 | |
| **Kalshi** (154 markets) | 4 (2 events) | 150 | No machine-readable dispute record exists. The 4 are documented controversial resolutions (the Khamenei markets; the Cardi B market), confirmed from The Hill and Fortune and from Kalshi's own records. All 4 fell in the development split by the registered hash, so the held-out Kalshi side is 61 controls only |

Source links: each Polymarket row has `source.market` (polymarket.com) and `source.api` (the Gamma API record it came from); each Kalshi row has
`source.api` (Kalshi's API) and, for the 4 cases, `source.reports` (the articles).

**Inputs given to the scorer** are only what existed before resolution: venue, question, rules text, end date. The market's own dispute
history is never passed (`test/validate.test.ts` checks every input). **Frozen before scoring:** `docs/validation/FREEZE.md`.

## 2. Run history, including what went wrong

1. **Run 1** scored the held-out test set once, as registered. The printed table listed some markets twice: the collector's one-day slices
   include both endpoints, so markets ending exactly at 00:00:00Z were collected twice (10,674 of 55,200 raw rows, 19%). The set had 1,172
   Polymarket rows for 952 distinct markets. Run 1 is kept, unedited, in `docs/results/m3/run1-with-duplicates/`; **do not use it.**
2. I had seen run 1's result (detection 59.3%, false alarm 39.9%, AUC 0.564) before deciding to fix the data. Removing duplicates is hygiene
   I would have applied whatever the result, and the protocol already provided for it. The Polymarket arm was rebuilt over distinct markets
   with the registered rules unchanged, and **run 2 is the result above.** The test set was therefore scored twice, and is not untouched any more.
3. **The same bug is in the frozen v2 priors**: they were computed from the duplicated rows. Over distinct markets there are 43,385 UMA-resolved
   markets (not 53,770), 326 disputed (not 421), a dispute rate of 0.751% (not 0.783%) and a delay p90 of 30.2 h (not 31.7 h)
   (`docs/results/m3/priors-deduplicated.json`). v2 stays frozen, because anchored v2 scores must stay verifiable. Rescoring with the corrected
   priors changes nothing in the test result (sensitivity below); the correction belongs in a v3.

## 3. Results (`npm run validate`, `docs/results/validation.json`)

Flag = score at least 34 (the frozen "medium" band). 95% intervals resample whole events (2,000 resamples, fixed seed). Precision is at the
real 0.78% base rate, because the set is enriched with disputes.

| Set | Disputed | Clean | Detection | False alarm | Precision at 0.78% | AUC |
|---|---|---|---|---|---|---|
| **Polymarket held-out test** | 73 | 209 | **53.4%** (39.1 to 68.4) | **41.1%** (33.3 to 48.2) | **1.0%** (0.7 to 1.4) | **0.542** (0.452 to 0.637) |
| same, excluding texts with an edit marker | 72 | 207 | 54.2% | 41.5% | 1.0% | 0.544 |
| Polymarket development | 164 | 502 | 44.5% (35.2 to 54.0) | 39.8% (34.8 to 44.7) | 0.9% | 0.479 (0.419 to 0.540) |
| Sensitivity: held-out test, deduplicated priors (a v3 candidate) | 73 | 209 | 53.4% | 41.1% | n/a | 0.542 |
| Kalshi held-out | 0 | 61 | no positives | **100%** | n/a | n/a |

The development set shows the same thing (AUC 0.48), and it was never used to change anything. v2 was not adjusted after any result.

## 4. Baselines (`npm run validate -- --baseline`, `docs/results/baseline.json`)

Held-out Polymarket test set, all baselines from the frozen code and tables, none fitted:

| Method | Detection | False alarm | Precision at 0.78% | AUC |
|---|---|---|---|---|
| Frozen v2 score | 53.4% | 41.1% | 1.01% | 0.542 |
| B0 no score (flags nothing) | 0% | 0% | undefined | 0.500 |
| B1 keyword-only wording check (flags 1+ vague phrase) | 60.3% | 49.3% | 0.96% | 0.549 |
| B2 venue-only prior (flags at 34) | 0% | 0% | undefined | 0.500 |
| B2' venue-only prior, flag everything | 100% | 100% | 0.78% | 0.500 |

**Does the score beat a baseline?** The criterion was fixed in advance: the paired 95% interval of the AUC difference must be entirely above 0.

| Comparison | AUC difference | 95% interval | Beats? |
|---|---|---|---|
| v2 minus B1 (keyword-only) | -0.007 | -0.069 to 0.054 | **No** |
| v2 minus B2 (venue-only) | 0.042 | -0.048 to 0.137 | **No** (no demonstrated difference) |
| v2 minus B0 (no score) | 0.042 | -0.048 to 0.137 | **No** (no demonstrated difference) |

The keyword-only check flags **more** disputed markets than the full score (60% against 53%), at a higher false-alarm rate (49% against 41%).
The ranking is no better. The extra sub-scores add nothing measurable on this data.

## 5. The misses, one by one

| # | Score | wording / sources / oracle | Question | Why it scored low | Link |
|---|---|---|---|---|---|
| 1 | 19 | 2 / 25 / 35 | Will any AI model reach 1520 Overall Arena Score by September 30, 2026? | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (lmarena.ai); [oracle] -15 rules fix a clock time for the observation | [1831352](https://polymarket.com/event/will-any-ai-model-reach-overall-arena-score-by-september-30) |
| 2 | 19 | 2 / 25 / 35 | Bitcoin Up or Down on August 6? | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (www.binance.com); [oracle] -15 rules fix a clock time for the observation | [571604](https://polymarket.com/event/bitcoin-up-or-down-on-august-6) |
| 3 | 20 | 12 / 20 / 35 | Megaquake by August 31? | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (earthquake.usgs.gov); [oracle] -15 rules fix a clock time for the observation | [563404](https://polymarket.com/event/megaquake-by-august-31) |
| 4 | 21 | 10 / 25 / 35 | Will Threads be #1 Free App in the US Apple App Store on October 10? | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (apps.apple.com); [oracle] -15 rules fix a clock time for the observation | [619143](https://polymarket.com/event/1-free-app-in-the-us-apple-app-store-on-october-10) |
| 5 | 21 | 10 / 25 / 35 | Will MrBeast's next video get less than 25 million views on day 1 | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (www.youtube.com); [oracle] -15 rules fix a clock time for the observation | [654249](https://polymarket.com/event/of-views-of-next-mrbeast-video-on-day-1-764) |
| 6 | 21 | 10 / 25 / 35 | Will Turks and Caicos Islands win Miss Universe 2025? | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (www.missuniverse.com); [oracle] -15 rules fix a clock time for the observation | [668178](https://polymarket.com/event/who-will-win-miss-universe-2025) |
| 7 | 21 | 10 / 25 / 35 | Will Estonia win Miss Universe 2025? | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (www.missuniverse.com); [oracle] -15 rules fix a clock time for the observation | [668173](https://polymarket.com/event/who-will-win-miss-universe-2025) |
| 8 | 22 | 2 / 25 / 50 | Axiom daily fees above $5M in 2025? | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (defillama.com); [sources] -10 rules name the source that decides | [578377](https://polymarket.com/event/axiom-daily-fees-above-5m-in-2025) |
| 9 | 24 | 2 / 25 / 50 | Big Bash League: Brisbane Heat vs Perth Scorchers (Game 1) - Team Top Batter Per | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (www.icc-cricket.com); [sources] -10 rules name the source that decides | [920069](https://polymarket.com/event/craus-bri-per-2025-12-19-team-top-batter) |
| 10 | 24 | 10 / 25 / 50 | Will the highest temperature in London be 76°F or higher on July 7? | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (www.wunderground.com); [sources] -10 rules name the source that decides | [559880](https://polymarket.com/event/highest-temperature-in-london-on-july-7) |
| 11 | 24 | 10 / 25 / 50 | Will the highest temperature in London be between 72-73°F on July 7? | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (www.wunderground.com); [sources] -10 rules name the source that decides | [559876](https://polymarket.com/event/highest-temperature-in-london-on-july-7) |
| 12 | 24 | 10 / 25 / 50 | Will the highest temperature in London be between 74-75°F on July 7? | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (www.wunderground.com); [sources] -10 rules name the source that decides | [559878](https://polymarket.com/event/highest-temperature-in-london-on-july-7) |
| 13 | 25 | 30 / 10 / 50 | Will Elon Musk post 880-919 tweets in April 2026? | [oracle] +50 no on-chain oracle; a person reads the source; [wording] +20 no explicit calendar date in the rules; [sources] +20 2 named source hosts | [1423713](https://polymarket.com/event/elon-musk-of-tweets-april-2026) |
| 14 | 26 | 22 / 25 / 50 | Will Justin Tucker sign with an NFL team this year? | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (www.nfl.com); [wording] +20 no explicit calendar date in the rules | [686306](https://polymarket.com/event/will-justin-tucker-sign-with-an-nfl-team-this-year) |
| 15 | 26 | 2 / 60 / 35 | Lighter market cap (FDV) >$2B one day after launch? | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [oracle] -15 rules fix a clock time for the observation | [556033](https://polymarket.com/event/lighter-market-cap-fdv-one-day-after-launch) |
| 16 | 26 | 2 / 60 / 35 | Will "Melania" score at least 10 on the Rotten Tomatoes Tomatometer? | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [oracle] -15 rules fix a clock time for the observation | [1193321](https://polymarket.com/event/melania-rotten-tomatoes-score) |
| 17 | 28 | 2 / 70 / 35 | Katy Perry and Justin Trudeau confirmed relationship by October 31? | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [oracle] -15 rules fix a clock time for the observation | [570342](https://polymarket.com/event/katy-perry-and-justin-trudeau-confirmed-relationship-by-october-31) |
| 18 | 28 | 10 / 60 / 35 | Will Powell say "Inflation" 40+ times during September press conference? | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [oracle] -15 rules fix a clock time for the observation | [570381](https://polymarket.com/event/what-will-powell-say-during-september-press-conference) |
| 19 | 28 | 10 / 60 / 35 | Will Powell say "Inflation" 50+ times during September press conference? | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [oracle] -15 rules fix a clock time for the observation | [570382](https://polymarket.com/event/what-will-powell-say-during-september-press-conference) |
| 20 | 28 | 10 / 60 / 35 | Will Powell say "Unemployment" or "Employment" 20+ times during September press  | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [oracle] -15 rules fix a clock time for the observation | [570937](https://polymarket.com/event/what-will-powell-say-during-september-press-conference) |
| 21 | 30 | 2 / 70 / 35 | Marlins vs. Reds | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [oracle] -15 rules fix a clock time for the observation | [560565](https://polymarket.com/event/mlb-mia-cin-2025-07-08) |
| 22 | 30 | 2 / 70 / 35 | Penguins vs. Golden Knights: O/U 7.5 | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [oracle] -15 rules fix a clock time for the observation | [1373433](https://polymarket.com/event/nhl-pit-las-2026-03-12) |
| 23 | 30 | 2 / 70 / 35 | Tigers vs. Nationals | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [oracle] -15 rules fix a clock time for the observation | [558266](https://polymarket.com/event/mlb-det-wsh-2025-07-02) |
| 24 | 30 | 2 / 70 / 35 | Senators vs. Canadiens: O/U 6.5 | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [oracle] -15 rules fix a clock time for the observation | [4003591](https://polymarket.com/event/nhl-ott-mon-2026-09-26) |
| 25 | 32 | 7 / 60 / 50 | Will Jack Doohan achieve the fastest lap in Practice 2 at the 2025 F1 Abu Dhabi  | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [sources] -10 rules name the source that decides | [786361](https://polymarket.com/event/f1-abu-dhabi-grand-prix-practice-2-fastest-lap-2025-12-05) |
| 26 | 33 | 2 / 70 / 50 | Will CF Cruz Azul win on 2025-10-21? | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [wording] -8 rules say what happens when the event cannot be decided | [625125](https://polymarket.com/event/mex-nec-caz-2025-10-21) |
| 27 | 33 | 2 / 70 / 50 | Will CR Flamengo win on 2025-11-15? | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [wording] -8 rules say what happens when the event cannot be decided | [641469](https://polymarket.com/event/bra-rec-fla-2025-11-15) |
| 28 | 33 | 2 / 70 / 50 | Will SC Recife vs. CR Flamengo end in a draw? | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [wording] -8 rules say what happens when the event cannot be decided | [641468](https://polymarket.com/event/bra-rec-fla-2025-11-15) |
| 29 | 33 | 2 / 70 / 50 | Will CA River Plate vs. CA Tucumán end in a draw? | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [wording] -8 rules say what happens when the event cannot be decided | [1360751](https://polymarket.com/event/arg-riv-cat-2026-03-08) |
| 30 | 33 | 2 / 70 / 50 | Will Club Necaxa vs. CF Cruz Azul end in a draw? | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [wording] -8 rules say what happens when the event cannot be decided | [625124](https://polymarket.com/event/mex-nec-caz-2025-10-21) |
| 31 | 33 | 55 / 40 / 35 | Will Iran close its airspace by July 15? | [oracle] +50 no on-chain oracle; a person reads the source; [wording] +25 the outcome is whatever a reader concludes from unnamed reporting, so two honest resolvers can disagree; [sources] +20 3 named source hosts | [2481463](https://polymarket.com/event/iran-closes-its-airspace-byptptpt-20260609184135829) |
| 32 | 33 | 2 / 70 / 50 | Will SC Recife win on 2025-11-15? | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source; [wording] -8 rules say what happens when the event cannot be decided | [641467](https://polymarket.com/event/bra-rec-fla-2025-11-15) |
| 33 | 33 | 10 / 70 / 50 | Zohran Mamdani gets the most first-choice votes in the 2025 New York City Mayora | [sources] +70 no source URL named in the rules; [oracle] +50 no on-chain oracle; a person reads the source | [552033](https://polymarket.com/event/nyc-mayor-dem-primary-1st-round-winner) |
| 34 | 33 | 47 / 50 / 35 | Will Trump agree to a tariff agreement with Brazil by November 30? | [oracle] +50 no on-chain oracle; a person reads the source; [sources] +35 one named source host (www.whitehouse.gov); [wording] +25 the outcome is whatever a reader concludes from unnamed reporting, so two honest resolvers can disagree | [652291](https://polymarket.com/event/which-countries-will-the-us-agree-to-tariff-agreements-with-by-november-30) |

Every one is a market that was later disputed and that the score rated as no worse than a typical clean one.

## 6. What the score reacts to

86 of 209 clean test markets were flagged. Findings among them (a market can have several):

| Finding | Flagged clean markets with it |
|---|---|
| [oracle] no on-chain oracle; a person reads the source | 86 (100%) |
| [wording] relies on sources the rules do not name | 83 (97%) |
| [sources] the source is a judgement over unnamed reporting | 83 (97%) |
| [wording] the outcome is whatever a reader concludes from unnamed reporting, so two honest resolvers can disagree | 82 (95%) |
| [sources] no source URL named in the rules | 73 (85%) |
| [wording] no explicit calendar date in the rules | 17 (20%) |
| [wording] depends on what counts as official | 17 (20%) |
| [sources] named source hosts  | 13 (15%) |

| Sub-score | Test AUC | Development AUC | Mean, disputed (test) | Mean, clean (test) |
|---|---|---|---|---|
| wording | 0.546 | 0.540 | 29.1 | 25.7 |
| sources | 0.561 | 0.481 | 67.8 | 63.0 |
| oracle | 0.518 | 0.460 | 41.8 | 41.2 |
| disputeHistory | 0.500 | 0.500 | 16.0 | 16.0 |
| settlementDelay | 0.389 | 0.392 | 21.5 | 23.7 |

(`disputeHistory` and `settlementDelay` are one constant for every Polymarket market, so they carry no signal by construction.)

| Feature of the rules text | Disputed | Clean |
|---|---|---|
| matches at least one vague-wording phrase | 62% | 49% |
| no calendar date in the text | 11% | 17% |
| shorter than 120 characters | 0% | 0% |
| names at least one URL | 37% | 36% |
| names a .gov/.mil/.int/.edu host | 9% | 4% |
| says what happens if undecidable (50-50, n/a, otherwise...) | 75% | 82% |
| contains the word "official"/"officially" | 58% | 55% |
| contains an edit marker (update, clarification...) | 1% | 2% |

Median rules-text length: disputed 725 characters, clean 657 characters.

| Phrase (regex) | Disputed | Clean |
|---|---|---|
| `consensus of credible reporting` | 46% | 41% |
| `credible (reporting\|sources)` | 47% | 42% |
| `(sole\|its\|their) discretion` | 0% | 0% |
| `\bclarif(y\|ication)` | 0% | 0% |
| `\bambigu` | 9% | 5% |
| `\b(substantially\|significant(ly)?\|materially)\b` | 1% | 0% |
| `\b(officially\|formally)\b` | 19% | 15% |
| `\bwidely reported\b` | 0% | 0% |
| `\b(approximately\|roughly\|around)\b` | 0% | 0% |
| `\b(deemed\|considered to be\|in the spirit)\b` | 2% | 1% |
| `\b(says?\|mentions?\|announces?\|tweets?)\b` | 6% | 2% |

Reading these tables (descriptive; **none of it was used to change v2**):
- **Polymarket's own boilerplate dominates.** 42% of all 948 markets carry the sentence "...a consensus of credible reporting". The score
  charges it as risk in wording and sources, and it appears in disputed and clean markets alike (46% and 41%).
- **Every sub-score is close to a coin flip.** The best test-set AUC (sources, 0.56) is 0.48 on the development set, which is noise.
  `disputeHistory` is one constant for every Polymarket market, so it cannot separate anything; `settlementDelay` is below 0.5 because
  disputed texts more often say a market "may resolve as soon as" the result is known, which the method treats as lower risk.
- **Where the texts differ at all, the differences are small:** vague-wording phrases appear in 62% of disputed and 49% of clean texts, "says/mentions/announces"
  in 6% and 2%, a `.gov`-type host in 9% and 4%, and disputed texts are a little longer (median 725 against 657 characters).

## 7. What the score cannot detect

- **Disputes that come from how a result is counted, not from the words.** Of the 34 held-out disputed markets the score missed, 12 are sports
  results or match props (a win, a draw, an over/under, a fastest lap), 4 count words or posts (three Powell press-conference word counts and a
  tweet count), 3 are the same London temperature series, and most of the rest name one specific outside data source (Apple's App Store ranking,
  YouTube views, the USGS, Binance, DefiLlama, the Miss Universe site). Their texts read cleanly: the score cannot see that a transcript, a
  ranking or a sensor reading was the thing people later argued about. **None of the 34 contains Polymarket's "consensus of credible reporting"
  sentence**, so the score, which charges that sentence as risk, rates exactly these markets lower than the typical clean one.
- **Manipulation and voting.** It sees no UMA proposals, votes, stakes or voters, so a market can be disputed because of who is in the vote.
- **The difference between ambiguous and merely standard text.** It cannot tell boilerplate shared by every market from wording that
  caused a dispute.
- **A market's own dispute risk from its topic.** Topic is not in the score, and the controls are not matched on topic.
- **Anything about Kalshi.** The 34 cut-off flags every Kalshi market (controls score 34 to 54, median 47: Kalshi rules rarely name a URL, and the
  two low-risk sub-scores are excluded, so the mean of three high numbers is high). The four documented cases score 47 to 50, inside the controls'
  range. Two events can show nothing either way.

## 8. Limits of this validation

- **Rules text was fetched after resolution.** A clarification added after a dispute would leak the label into the text. Only 1% of disputed and
  2% of clean texts carry an edit marker, and excluding them changes nothing, but unmarked edits cannot be seen.
- **The label is a UMA dispute**, one kind of resolution trouble. Markets that were resolved controversially without a formal dispute are in the clean group.
- **Not a random sample** (the first page of up to 100 markets per end-date day), one period (June 2025 to November 2026), and topic not matched.
- **Disputes cluster by event**; that is why the cap per event and the event-clustered bootstrap exist, but 73 held-out positives is a small number
  (the interval on detection is 39% to 68%).
- **The held-out test set was scored twice** (section 2). Any method built from what is shown here needs a **new** held-out set to be evaluated;
  this one is spent.
- **v2's conventions were never tuned** (5% disputed = maximum dispute risk, the oracle thresholds, the phrase points, the cut-off 34). They are
  tested here exactly as they were, and they did not separate the classes.

## 9. Reproduce (no keys, no network)

```bash
npm run validate                 # table, headline, hits and misses; writes docs/results/validation.json
npm run validate -- --baseline   # adds the baselines and the paired comparison; writes docs/results/baseline.json
npm run validate -- --split dev  # development split only
npx tsx scripts/validation-report.ts   # the descriptive tables above
npm test                         # includes the frozen-method pins, the set audit and the statistics tests
```
