/**
 * Prints the descriptive tables of docs/validation.md from the committed set. Offline and deterministic.
 * Descriptive only: nothing here is used to change the frozen method (PROTOCOL.md section 3).
 *   npx tsx scripts/validation-report.ts > docs/results/m3/report-tables.md
 */
import { FLAG_THRESHOLD, auc, loadSet, score, type Scored } from "../src/validate";
import { DATE_RE, VAGUE_PHRASES, hostsOf } from "../src/scoring/v2";

const all = score(loadSet()).filter((r) => r.venue === "polymarket");
const test = all.filter((r) => r.split === "test"), dev = all.filter((r) => r.split === "dev");
const D = (rows: Scored[]) => rows.filter((r) => r.label === "disputed"), C = (rows: Scored[]) => rows.filter((r) => r.label === "clean");
const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(0)}%` : "n/a");
const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

console.log("### Held-out test set: every disputed market the score did not flag\n");
console.log("| # | Score | wording / sources / oracle | Question | Why it scored low | Link |\n|---|---|---|---|---|---|");
const misses = D(test).filter((r) => r.score < FLAG_THRESHOLD).sort((a, b) => a.score - b.score);
misses.forEach((r, i) => {
  const top = r.findings.filter((f) => ["wording", "sources", "oracle"].includes(f.subscore) && f.points !== 0).sort((a, b) => Math.abs(b.points) - Math.abs(a.points)).slice(0, 3).map((f) => `[${f.subscore}] ${f.points > 0 ? "+" : ""}${Math.round(f.points)} ${f.why}`).join("; ");
  console.log(`| ${i + 1} | ${r.score} | ${r.subscores.wording} / ${r.subscores.sources} / ${r.subscores.oracle} | ${esc(r.question.slice(0, 80))} | ${esc(top || "no finding: a clean-looking text")} | [${r.id}](${r.source.market ?? r.source.api}) |`);
});

console.log("\n### Held-out test set: the clean markets the score flagged (false alarms), by the finding that carried them\n");
const fa = C(test).filter((r) => r.score >= FLAG_THRESHOLD);
const counts = new Map<string, number>();
for (const r of fa) for (const f of r.findings) if (f.points > 0 && ["wording", "sources", "oracle"].includes(f.subscore)) counts.set(`[${f.subscore}] ${f.why.replace(/\(.*?\)/g, "").replace(/\d+ named source hosts|one named source host/, "named source hosts")}`, (counts.get(`[${f.subscore}] ${f.why.replace(/\(.*?\)/g, "").replace(/\d+ named source hosts|one named source host/, "named source hosts")}`) ?? 0) + 1);
console.log(`${fa.length} of ${C(test).length} clean test markets were flagged. Findings among them (a market can have several):\n`);
console.log("| Finding | Flagged clean markets with it |\n|---|---|");
for (const [k, v] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`| ${esc(k)} | ${v} (${pct(v, fa.length)}) |`);

console.log("\n### Which sub-score separates disputed from clean? (AUC, 0.5 = no signal)\n");
console.log("| Sub-score | Test AUC | Development AUC | Mean, disputed (test) | Mean, clean (test) |\n|---|---|---|---|---|");
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
for (const k of ["wording", "sources", "oracle", "disputeHistory", "settlementDelay"]) {
  const g = (rows: Scored[], l: "disputed" | "clean") => rows.filter((r) => r.label === l).map((r) => r.subscores[k] as number);
  const a = (rows: Scored[]) => auc(g(rows, "disputed"), g(rows, "clean"));
  console.log(`| ${k} | ${a(test)?.toFixed(3)} | ${a(dev)?.toFixed(3)} | ${mean(g(test, "disputed")).toFixed(1)} | ${mean(g(test, "clean")).toFixed(1)} |`);
}
console.log("\n(`disputeHistory` and `settlementDelay` are one constant for every Polymarket market, so they carry no signal by construction.)");

console.log("\n### What differs between the rules texts of disputed and clean markets (test + development, descriptive)\n");
console.log("| Feature of the rules text | Disputed | Clean |\n|---|---|---|");
const both = [...test, ...dev];
const feat: [string, (r: Scored) => boolean][] = [
  ["matches at least one vague-wording phrase", (r) => r.keywordHits > 0],
  ["no calendar date in the text", (r) => !DATE_RE.test(r.rulesText)],
  ["shorter than 120 characters", (r) => r.rulesText.trim().length < 120],
  ["names at least one URL", (r) => hostsOf(r.rulesText).length > 0],
  ["names a .gov/.mil/.int/.edu host", (r) => hostsOf(r.rulesText).some((h) => /\.(gov|mil|int|edu)(\.[a-z]{2})?$/i.test(h))],
  ["says what happens if undecidable (50-50, n/a, otherwise...)", (r) => /\b(50-50|50\/50|n\/a|void(ed)?|cancel(l)?ed|if (no|neither)|otherwise)\b/i.test(r.rulesText)],
  ["contains the word \"official\"/\"officially\"", (r) => /\bofficial(ly)?\b/i.test(r.rulesText)],
  ["contains an edit marker (update, clarification...)", (r) => !!r.editMarker],
];
for (const [name, f] of feat) console.log(`| ${name} | ${pct(D(both).filter(f).length, D(both).length)} | ${pct(C(both).filter(f).length, C(both).length)} |`);
console.log(`\nMedian rules-text length: disputed ${[...D(both)].map((r) => r.rulesText.length).sort((a, b) => a - b)[Math.floor(D(both).length / 2)]} characters, clean ${[...C(both)].map((r) => r.rulesText.length).sort((a, b) => a - b)[Math.floor(C(both).length / 2)]} characters.`);
console.log("\n### How often each vague-wording phrase appears (test + development)\n");
console.log("| Phrase (regex) | Disputed | Clean |\n|---|---|---|");
for (const p of VAGUE_PHRASES) console.log(`| \`${esc(p.re.source)}\` | ${pct(D(both).filter((r) => p.re.test(r.rulesText)).length, D(both).length)} | ${pct(C(both).filter((r) => p.re.test(r.rulesText)).length, C(both).length)} |`);
