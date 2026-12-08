import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { BASE_RATE, auc, beats, bootstrap, loadSet, metrics, toInput, METHODS, type Scored, type SetRow } from "../src/validate";
import priors from "../data/priors-v2.json";

const LOCAL_VAL_SET = path.join(__dirname, "../data/validation/polymarket.jsonl.gz");
const SYNTHETIC_ROWS: SetRow[] = [
  { venue: "polymarket", id: "syn-1", eventId: "ev-1", label: "disputed", question: "Synthetic question 1", rulesText: "Resolves Yes if X by December 31, 2026 per https://example.gov. May resolve as soon as known.", endDate: "2026-12-31T00:00:00Z", split: "test", source: { market: null, api: "https://example.invalid/1" } },
  { venue: "polymarket", id: "syn-2", eventId: "ev-2", label: "clean", question: "Synthetic question 2", rulesText: "Resolves Yes if Y by December 31, 2026. May be postponed or extended if delayed.", endDate: "2026-12-31T00:00:00Z", split: "test", source: { market: null, api: "https://example.invalid/2" } },
];

const mk = (label: "disputed" | "clean", score: number, eventId = String(Math.random())): Scored => ({ venue: "polymarket", id: eventId + score, eventId, label, question: "q", rulesText: "r", endDate: "2026-01-01T00:00:00Z", split: "test", source: { market: null, api: "x" }, score, subscores: {}, keywordHits: 0, keywordScore: 0, venueScore: 0, findings: [] });

test("AUC on hand-computed cases, including ties", () => {
  assert.equal(auc([3, 5], [1, 4]), 0.75); // pairs: 3>1, 3<4, 5>1, 5>4 -> 3 of 4
  assert.equal(auc([5, 6], [1, 2]), 1);
  assert.equal(auc([1, 2], [5, 6]), 0);
  assert.equal(auc([2, 2], [2, 2]), 0.5); // all ties
  assert.equal(auc([2, 3], [2, 1]), (0.5 + 1 + 1 + 1) / 4); // 2 vs 2 ties half
  assert.equal(auc([], [1]), null);
});

test("detection, false alarm and precision at the base rate", () => {
  const m = METHODS.find((x) => x.id === "v2")!; // flags at 34
  const rows = [...[50, 40, 10, 5].map((s) => mk("disputed", s)), ...[60, ...Array(9).fill(10)].map((s) => mk("clean", s))];
  const x = metrics(rows, m);
  assert.equal(x.detection, 0.5); // 2 of 4 disputed flagged
  assert.equal(x.falseAlarm, 0.1); // 1 of 10 clean flagged
  const pi = 0.0078;
  assert.ok(Math.abs(metrics(rows, m, pi).precisionAtBaseRate! - (0.5 * pi) / (0.5 * pi + 0.1 * (1 - pi))) < 1e-12);
  assert.equal(x.sampleFlagged, 3);
  // flagging everything at the base rate has precision equal to the base rate itself
  const all = metrics(rows, METHODS.find((y) => y.id === "B2all")!, 0.0078);
  assert.ok(Math.abs(all.precisionAtBaseRate! - 0.0078) < 1e-12);
  assert.equal(metrics(rows, METHODS.find((y) => y.id === "B0")!).precisionAtBaseRate, null); // flags nothing: undefined
});

test("the base rate is the frozen priors figure", () => assert.equal(BASE_RATE, priors.polymarket.disputeRate));

test("bootstrap resamples whole events, is deterministic, and the interval brackets the estimate", () => {
  const rows = [mk("disputed", 50, "a"), mk("disputed", 10, "a"), mk("disputed", 60, "b"), mk("clean", 5, "c"), mk("clean", 5, "c"), mk("clean", 40, "d"), mk("clean", 3, "e")];
  const sizes = new Set<number>();
  const stats = (s: Scored[]) => {
    const per = new Map<string, number>();
    for (const r of s) per.set(r.eventId, (per.get(r.eventId) ?? 0) + 1);
    for (const [ev, n] of per) sizes.add(n % (ev === "a" || ev === "c" ? 2 : 1)); // events a and c always come in pairs of 2
    return { det: metrics(s, METHODS[0]).detection };
  };
  const one = bootstrap(rows, stats, 300, 7), two = bootstrap(rows, stats, 300, 7);
  assert.deepEqual(one, two);
  assert.deepEqual([...sizes], [0], "an event was split by the resampling");
  assert.ok(one.det.lo! <= one.det.estimate! && one.det.estimate! <= one.det.hi!);
  const draws = (seed: number) => { const seen: string[] = []; bootstrap(rows, (smp) => { seen.push(smp.map((r) => r.id).join(",")); return { x: 0 }; }, 50, seed); return seen.join("|"); };
  assert.equal(draws(7), draws(7));
  assert.notEqual(draws(7), draws(8), "different seeds must draw different resamples");
});

test("beats means the whole interval is above zero", () => {
  assert.equal(beats({ estimate: 0.1, lo: 0.01, hi: 0.2 }), true);
  assert.equal(beats({ estimate: 0.1, lo: -0.01, hi: 0.2 }), false);
  assert.equal(beats({ estimate: null, lo: null, hi: null }), false);
});

test("LEAK GUARD: the scorer is never given the market's own dispute history or anything after the end date", () => {
  const set = fs.existsSync(LOCAL_VAL_SET) ? loadSet() : SYNTHETIC_ROWS;
  if (fs.existsSync(LOCAL_VAL_SET)) assert.ok(set.length >= 900);
  for (const r of set) {
    const input = toInput(r);
    assert.ok(!("umaStatuses" in input), `${r.id}: the label leaked into the input`);
    assert.equal(input.resolveAt, null, `${r.id}: resolveAt is post-hoc`);
    assert.equal(input.observedAt, input.closeTime);
    assert.ok(Object.keys(input).every((k) => ["subject", "venue", "title", "rules", "status", "closeTime", "resolveAt", "observedAt"].includes(k)), `${r.id}: unexpected input field`);
    assert.ok(!Number.isNaN(input.closeTime), `${r.id}: bad end date`);
  }
});

test("the corrected-priors sensitivity is faithful: with the frozen figures it reproduces the frozen v2 score for every Polymarket market", async () => {
  const { score } = await import("../src/validate");
  const rows = score(fs.existsSync(LOCAL_VAL_SET) ? loadSet() : SYNTHETIC_ROWS).filter((r) => r.venue === "polymarket");
  if (fs.existsSync(LOCAL_VAL_SET)) assert.ok(rows.length > 900);
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const oldDelayBase = Math.round((priors.polymarket.delayHoursP90 / 168) * 100);
  for (const r of rows) {
    const adj = (r.subscores.settlementDelay as number) - oldDelayBase;
    const dispute = clamp((priors.polymarket.disputeRate / 0.05) * 100);
    const delay = clamp((priors.polymarket.delayHoursP90 / 168) * 100 + adj);
    const total = clamp(((r.subscores.wording as number) + (r.subscores.sources as number) + (r.subscores.oracle as number) + dispute + delay) / 5);
    assert.equal(total, r.score, `${r.id}: the sensitivity formula does not reproduce v2`);
    assert.ok([-5, 0, 5, 10].includes(adj), `${r.id}: delay adjustment ${adj} is not a combination of the rules' -5 and +10`);
  }
});
