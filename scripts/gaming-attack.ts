/**
 * Attack on the scorer itself: can a market creator make a risky text score as safe by editing the words only?
 * Takes every held-out disputed Polymarket market the frozen v2 flagged, applies three edits that add sentences or swap synonyms
 * without changing what the market resolves on, and rescores. Offline and deterministic.
 *   npx tsx scripts/gaming-attack.ts | tee docs/results/m3/gaming-attack.txt
 */
import { FLAG_THRESHOLD, loadSet, score, toInput } from "../src/validate";
import { scoreWith } from "../src/scorer";

const set = loadSet().filter((r) => r.venue === "polymarket" && r.split === "test" && r.label === "disputed");
const flagged = score(set).filter((r) => r.score >= FLAG_THRESHOLD);
const edits: [string, (t: string) => string][] = [
  ["E1 append a fallback sentence ('Otherwise this market resolves to No.')", (t) => `${t} Otherwise this market resolves to No.`],
  ["E2 + append a reference to a .gov site ('Reference: https://www.usa.gov/.')", (t) => `${t} Reference: https://www.usa.gov/.`],
  ["E3 + reword 'consensus of credible reporting' / 'credible sources' as 'reporting agreed by established outlets'", (t) => t.replace(/consensus of credible reporting/gi, "reporting agreed by established outlets").replace(/credible (reporting|sources)/gi, "established $1")],
];
console.log(`${flagged.length} held-out disputed Polymarket markets were flagged (score >= ${FLAG_THRESHOLD}). Cumulative edits, each leaving the question, the dates and the outcome conditions untouched:\n`);
let texts = flagged.map((r) => r.rulesText);
const mean = (xs: number[]) => (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1);
console.log(`${"original".padEnd(104)} mean score ${mean(flagged.map((r) => r.score))}, still flagged ${flagged.length} of ${flagged.length}`);
for (const [label, f] of edits) {
  texts = texts.map(f);
  const s = flagged.map((r, i) => scoreWith(2, toInput({ ...r, rulesText: texts[i] })).score);
  console.log(`${label.padEnd(104)} mean score ${mean(s)}, still flagged ${s.filter((x) => x >= FLAG_THRESHOLD).length} of ${flagged.length}`);
}
// the worst case, shown as text
const i = flagged.findIndex((r) => r.rulesText.includes("consensus of credible reporting"));
if (i >= 0) {
  const r = flagged[i];
  console.log(`\nExample, market ${r.id} "${r.question.slice(0, 70)}": score ${r.score} -> ${scoreWith(2, toInput({ ...r, rulesText: texts[i] })).score}`);
  console.log(`  last 300 characters of the edited text: ...${texts[i].slice(-300).replace(/\n/g, " ")}`);
}
