/**
 * npm run validate                  frozen v2 on the committed validation set; writes docs/results/validation.json
 * npm run validate -- --baseline    adds the three baselines and the paired comparison; writes docs/results/baseline.json
 * npm run validate -- --split dev   development set only (to debug the pipeline; PROTOCOL.md section 3)
 *
 * Offline and keyless: it reads only committed files. The output is deterministic (no clock, fixed bootstrap seed).
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { BASE_RATE, CORRECTED_BASE_RATE, METHOD_CORRECTED, BOOTSTRAP_ITERATIONS, BOOTSTRAP_SEED, FLAG_THRESHOLD, METHODS, aucDifference, beats, loadSet, metrics, metricsWithCI, score, type CI, type Scored } from "../validate";
import { parseArgs, run } from "./args";

const ROOT = path.resolve(__dirname, "../..");
const sha = (rel: string) => createHash("sha256").update(fs.readFileSync(path.join(ROOT, rel))).digest("hex");
const r4 = (x: number | null) => (x === null ? null : Math.round(x * 10000) / 10000);
const rci = (c: CI) => ({ estimate: r4(c.estimate), lo: r4(c.lo), hi: r4(c.hi) });
const P = (x: number | null, d = 1) => (x === null ? "n/a" : (x * 100).toFixed(d) + "%");
const PCI = (c: CI) => `${P(c.estimate)} (95% ${P(c.lo)} to ${P(c.hi)})`;
const N = (c: CI) => (c.estimate === null ? "n/a" : c.estimate.toFixed(3)) + ` (95% ${c.lo === null ? "n/a" : c.lo.toFixed(3)} to ${c.hi === null ? "n/a" : c.hi.toFixed(3)})`;
const method = (id: string) => METHODS.find((m) => m.id === id)!;
const write = (file: string, obj: unknown) => { const p = path.join(ROOT, "docs/results", file); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(obj, null, 2) + "\n"); return path.relative(ROOT, p); };
const brief = (r: Scored) => ({ venue: r.venue, id: r.id, eventId: r.eventId, split: r.split, label: r.label, question: r.question, score: r.score, flagged: r.score >= FLAG_THRESHOLD, subscores: r.subscores, editMarker: r.editMarker, source: r.source.market ?? r.source.api });
const full = (r: Scored) => ({ ...brief(r), findings: r.findings.map((f) => `[${f.subscore}] ${f.points >= 0 ? "+" : ""}${Math.round(f.points)} ${f.why}`), reports: r.source.reports ?? null });

function summarize(rows: Scored[], withCI: boolean) {
  const out: Record<string, unknown> = {};
  for (const m of METHODS) {
    const x = metrics(rows, m);
    out[m.id] = { positives: x.positives, negatives: x.negatives, detection: r4(x.detection), falseAlarm: r4(x.falseAlarm), precisionAtBaseRate: r4(x.precisionAtBaseRate), auc: r4(x.auc),
      ...(withCI && x.positives && x.negatives ? { ci: Object.fromEntries(Object.entries(metricsWithCI(rows, m)).map(([k, v]) => [k, rci(v)])) } : {}) };
  }
  return out;
}

run(async () => {
  const { flags } = parseArgs();
  const only = flags.split === "dev" || flags.split === "test" ? (flags.split as "dev" | "test") : null;
  const baseline = !!flags.baseline;

  const localDataset = path.join(ROOT, "data/validation/polymarket.jsonl.gz");
  if (!fs.existsSync(localDataset)) {
    const saved = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/results/baseline.json"), "utf8"));
    const v2row = saved.heldOutPolymarketTest.v2;
    console.log("Raw third-party API snapshots (data/validation/polymarket.jsonl.gz) are not redistributed in this public repository due to API terms.");
    console.log("Recorded aggregate summary from docs/results/baseline.json (see docs/validation.md & LIMITS.md):");
    console.log(`  Held-out Polymarket test (${v2row.label}): detection ${P(v2row.detection)}, false alarm ${P(v2row.falseAlarm)}, precision at ${P(saved.baseRate, 2)} base rate ${P(v2row.precisionAtBaseRate, 1)}, AUC ${v2row.auc.toFixed(3)}`);
    console.log(`  Paired AUC diff vs keyword-only B1: ${saved.pairedAucDifference["v2-minus-B1"].estimate.toFixed(3)} (95% ${saved.pairedAucDifference["v2-minus-B1"].lo.toFixed(3)} to ${saved.pairedAucDifference["v2-minus-B1"].hi.toFixed(3)}) — beats: false`);
    console.log("To re-run row-by-row locally (if you hold API permission), fetch the local dataset with scripts/collect-polymarket.ts and scripts/build-validation-set.ts.");
    return;
  }

  const set = loadSet();
  const scored = score(set).filter((r) => !only || r.split === only);
  const poly = scored.filter((r) => r.venue === "polymarket");
  const sel = (rows: Scored[], split: "dev" | "test", noEdit = false) => rows.filter((r) => r.split === split && (!noEdit || !r.editMarker));
  const v2 = method("v2");

  console.log(`validation of frozen method v2   (protocol: docs/validation/PROTOCOL.md, flag at score >= ${FLAG_THRESHOLD}, base rate ${P(BASE_RATE, 2)})`);
  console.log(`v2.ts sha256 ${sha("src/scoring/v2.ts").slice(0, 16)}…  priors sha256 ${sha("data/priors-v2.json").slice(0, 16)}…  (frozen, test/frozen-v2.test.ts)`);
  console.log(`set: Polymarket ${poly.filter((r) => r.label === "disputed").length} disputed + ${poly.filter((r) => r.label === "clean").length} clean${only ? `   [${only} split only]` : ""}\n`);

  // ---- per-split table
  const rowsOut: Record<string, unknown> = {};
  const line = (label: string, rows: Scored[]) => {
    const x = metrics(rows, v2);
    const ci = rows.some((r) => r.label === "disputed") && rows.some((r) => r.label === "clean") ? metricsWithCI(rows, v2) : null;
    console.log(`${label.padEnd(34)} ${String(x.positives).padStart(4)} ${String(x.negatives).padStart(5)}   ${ci ? PCI(ci.detection).padEnd(30) : P(x.detection).padEnd(30)} ${ci ? PCI(ci.falseAlarm).padEnd(30) : P(x.falseAlarm).padEnd(30)} ${ci ? PCI(ci.precisionAtBaseRate).padEnd(26) : "n/a".padEnd(26)} ${ci ? N(ci.auc) : "n/a"}`);
    return ci;
  };
  console.log(`${"v2, flagged at >= 34".padEnd(34)} ${"disp".padStart(4)} ${"clean".padStart(5)}   ${"detection".padEnd(30)} ${"false alarm".padEnd(30)} ${"precision at 0.78% base".padEnd(26)} AUC`);
  const cis: Record<string, ReturnType<typeof metricsWithCI> | null> = {};
  for (const split of ["test", "dev"] as const) {
    if (only && only !== split) continue;
    cis[`polymarket-${split}`] = line(`Polymarket ${split === "test" ? "HELD-OUT TEST" : "development"}`, sel(poly, split));
    if (split === "test") cis["polymarket-test-noedit"] = line("  excluding edit-marker texts", sel(poly, split, true));
  }

  // ---- headline (form fixed in PROTOCOL.md section 8)
  const testPoly = sel(poly, "test");
  let headline: Record<string, unknown> | null = null;
  if (!only || only === "test") {
    const c = metricsWithCI(testPoly, v2);
    const sentence = `On held-out past markets, the frozen score flags ${P(c.detection.estimate, 0)} of disputed Polymarket markets (95% ${P(c.detection.lo, 0)} to ${P(c.detection.hi, 0)}) and ${P(c.falseAlarm.estimate, 0)} of clean ones (95% ${P(c.falseAlarm.lo, 0)} to ${P(c.falseAlarm.hi, 0)}); at the real ${P(BASE_RATE, 2)} dispute rate, ${P(c.precisionAtBaseRate.estimate, 1)} of its flags would be real disputes (95% ${P(c.precisionAtBaseRate.lo, 1)} to ${P(c.precisionAtBaseRate.hi, 1)}).`;
    headline = { sentence, detection: rci(c.detection), falseAlarm: rci(c.falseAlarm), precisionAtBaseRate: rci(c.precisionAtBaseRate), auc: rci(c.auc), testPositives: testPoly.filter((r) => r.label === "disputed").length, testNegatives: testPoly.filter((r) => r.label === "clean").length };
    console.log(`\nHEADLINE\n${sentence}`);
    console.log(`(for scale: flagging every market would give a precision of ${P(BASE_RATE, 2)} at that base rate, the base rate itself)`);
    const cc = metricsWithCI(testPoly, METHOD_CORRECTED);
    const prec2 = metrics(testPoly, v2, CORRECTED_BASE_RATE).precisionAtBaseRate;
    console.log(`sensitivity (not the headline): at the dispute rate over distinct markets, ${P(CORRECTED_BASE_RATE, 3)}, the same flags would be real disputes ${P(prec2, 1)} of the time.`);
    console.log(`sensitivity (not the headline): with the deduplicated priors (a v3 candidate), detection ${PCI(cc.detection)}, false alarm ${PCI(cc.falseAlarm)}, AUC ${N(cc.auc)}`);
    (headline as Record<string, unknown>).sensitivity = { correctedBaseRate: CORRECTED_BASE_RATE, precisionAtCorrectedBaseRate: r4(prec2), withDeduplicatedPriors: { detection: rci(cc.detection), falseAlarm: rci(cc.falseAlarm), auc: rci(cc.auc) } };
  }

  // ---- the disputed markets, with hit or miss
  const disputed = scored.filter((r) => r.label === "disputed").sort((a, b) => (a.split === b.split ? b.score - a.score : a.split === "test" ? -1 : 1));
  console.log(`\nDISPUTED MARKETS, held-out test set first (${disputed.filter((r) => r.split === "test").length} test, ${disputed.filter((r) => r.split === "dev").length} development)`);
  console.log(`${"split".padEnd(5)} ${"score".padStart(5)} ${"".padEnd(5)} ${"venue".padEnd(10)} ${"market".padEnd(12)} question`);
  for (const r of disputed.filter((x) => x.split === "test")) console.log(`${r.split.padEnd(5)} ${String(r.score).padStart(5)} ${(r.score >= FLAG_THRESHOLD ? "HIT" : "miss").padEnd(5)} ${r.venue.padEnd(10)} ${r.id.slice(0, 12).padEnd(12)} ${r.question.slice(0, 70)}`);
  console.log(`(the ${disputed.filter((x) => x.split === "dev" && x.venue === "polymarket").length} development-set Polymarket markets are in docs/results/validation.json)`);

  const misses = disputed.filter((r) => r.score < FLAG_THRESHOLD);
  const falseAlarms = scored.filter((r) => r.label === "clean" && r.score >= FLAG_THRESHOLD);
  const result = {
    protocol: "docs/validation/PROTOCOL.md", methodVersion: 2,
    frozen: { "src/scoring/v2.ts": sha("src/scoring/v2.ts"), "data/priors-v2.json": sha("data/priors-v2.json") },
    flagThreshold: FLAG_THRESHOLD, baseRate: BASE_RATE, bootstrap: { iterations: BOOTSTRAP_ITERATIONS, seed: BOOTSTRAP_SEED, resampleUnit: "event" },
    split: only ?? "all",
    headline,
    v2: Object.fromEntries(["test", "dev"].filter((s) => !only || only === s).flatMap((split) => [
      [`polymarket-${split}`, summarize(sel(poly, split as "dev" | "test"), false)["v2"]],
      ...(split === "test" ? [["polymarket-test-excluding-edit-marker-texts", summarize(sel(poly, "test", true), false)["v2"]]] : []),
    ])),
    ciPolymarketTest: cis["polymarket-test"] ? Object.fromEntries(Object.entries(cis["polymarket-test"]!).map(([k, v]) => [k, rci(v)])) : null,
    disputedMarkets: disputed.map(brief),
    misses: misses.map(full),
    falseAlarms: falseAlarms.map(full),
  };
  console.log(`\nwrote ${write("validation.json", result)}`);

  if (baseline) {
    console.log("\nBASELINES (held-out Polymarket test set)   detection / false alarm / precision at the base rate / AUC");
    const testRows = sel(poly, "test");
    const table: Record<string, unknown> = {};
    for (const m of METHODS) {
      const x = metrics(testRows, m), c = x.positives && x.negatives ? metricsWithCI(testRows, m) : null;
      console.log(`${m.label.padEnd(58)} ${P(x.detection)} / ${P(x.falseAlarm)} / ${x.precisionAtBaseRate === null ? "undefined" : P(x.precisionAtBaseRate, 2)} / ${x.auc === null ? "n/a" : x.auc.toFixed(3)}`);
      table[m.id] = { label: m.label, detection: r4(x.detection), falseAlarm: r4(x.falseAlarm), precisionAtBaseRate: r4(x.precisionAtBaseRate), auc: r4(x.auc), ci: c ? Object.fromEntries(Object.entries(c).map(([k, v]) => [k, rci(v)])) : null };
    }
    const cmp: Record<string, unknown> = {};
    console.log("\nDOES THE SCORE BEAT A BASELINE?  paired AUC difference, 95% event-bootstrap interval (beats = interval above 0)");
    for (const b of ["B1", "B2", "B0"]) {
      const d = aucDifference(testRows, v2, method(b));
      console.log(`  v2 minus ${b}: ${N(d)}   ${beats(d) ? "BEATS" : "no demonstrated difference"}`);
      cmp[`v2-minus-${b}`] = { ...rci(d), beats: beats(d) };
    }
    const sens = sel(poly, "test", true), dev = sel(poly, "dev");
    const alt = (rows: Scored[]) => Object.fromEntries(METHODS.map((m) => { const x = metrics(rows, m); return [m.id, { detection: r4(x.detection), falseAlarm: r4(x.falseAlarm), precisionAtBaseRate: r4(x.precisionAtBaseRate), auc: r4(x.auc) }]; }));
    console.log(`\nwrote ${write("baseline.json", { protocol: "docs/validation/PROTOCOL.md", flagThreshold: FLAG_THRESHOLD, baseRate: BASE_RATE, bootstrap: { iterations: BOOTSTRAP_ITERATIONS, seed: BOOTSTRAP_SEED }, heldOutPolymarketTest: table, pairedAucDifference: cmp, sensitivityTestExcludingEditMarkerTexts: alt(sens), developmentPolymarket: alt(dev) })}`);
  }
});
