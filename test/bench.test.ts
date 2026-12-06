import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CATEGORIES, runBench, toJson } from "../bench/bench";
import { FIXTURE_DIR, verifyFixtures } from "../bench/vm";

const results = runBench();
const byId = (id: string) => {
  const a = results.attacks.find((x) => x.id === id);
  assert.ok(a, `attack ${id} present`);
  return a;
};

test("bench runs at least 30 attacks, each with exactly one category", () => {
  assert.ok(results.attacks.length >= 30, `${results.attacks.length} attacks`);
  assert.equal(new Set(results.attacks.map((a) => a.id)).size, results.attacks.length, "ids are unique");
  for (const a of results.attacks) {
    assert.ok(CATEGORIES.includes(a.category), `${a.id} has category ${a.category}`);
    assert.ok(a.name && a.area && a.description && a.expected && a.observed && a.property, `${a.id} is fully described`);
  }
});

test("totals add up and match docs/results/bench.json", () => {
  const t = results.totals;
  assert.equal(CATEGORIES.reduce((n, c) => n + t[c], 0), t.attacks);
  for (const c of CATEGORIES) assert.equal(t[c], results.attacks.filter((a) => a.category === c).length);
  const onDisk = JSON.parse(fs.readFileSync(path.join(__dirname, "../docs/results/bench.json"), "utf8"));
  assert.deepEqual(onDisk.totals, results.totals);
  assert.deepEqual(onDisk.fixtures, results.fixtures);
  assert.equal(fs.readFileSync(path.join(__dirname, "../docs/results/bench.json"), "utf8"), toJson(results), "committed results are current (run npm run bench)");
});

test("the run is deterministic: two runs give identical JSON", () => {
  assert.equal(toJson(runBench()), toJson(results));
  assert.doesNotMatch(toJson(results), /\/Users\/|\d{4}-\d{2}-\d{2}T/, "no absolute paths or timestamps");
});

test("the three watcher cases are present with the honest results", () => {
  // Suppress the earliest update, nobody watching: the outcome flips and nothing detects it.
  assert.equal(byId("N01").category, "MISSED");
  assert.match(byId("N01").observed, /settled NO .*says YES.*match=true/);
  // Same sequence with a watcher: the attacker's later update is refused, the market settles YES.
  assert.equal(byId("N02").category, "NEEDS_WATCHER");
  assert.match(byId("N02").observed, /NotEarlier.*settled YES/);
  // Honest late correction: accepted by design.
  assert.equal(byId("N03").category, "NEEDS_WATCHER");
  assert.match(byId("N03").observed, /accepted, replacing/);
  // Nobody submits anything: stuck (liveness), not a wrong outcome.
  assert.equal(byId("N06").category, "MISSED");
  assert.match(byId("N06").observed, /NoEvidence/);
  for (const id of ["N01", "N02", "N03", "N06"]) assert.equal(byId(id).needsWatcher, true);
});

test("controls, void cases, and the program's own checks behave as expected", () => {
  assert.equal(byId("C01").category, "HANDLED");
  assert.equal(byId("C02").category, "HANDLED");
  assert.equal(byId("V01").category, "HANDLED");
  assert.match(byId("V01").observed, /LP returned 49999999 of 50000000 micro-USDC/);
  assert.equal(byId("V07").category, "HANDLED");
  for (const [id, err] of [["W01", "AfterWindow"], ["W02", "BeforeWindow"], ["F01", "WrongFeed"], ["F09", "ConfidenceTooWide"], ["P01", "NotFullyVerified"], ["L07", "NotEarlier"], ["L10", "UseEvidenceFlow"], ["L06", "NoEvidence"], ["V02", "TooEarlyToVoid"], ["V03", "EvidenceExists"], ["V04", "AlreadyResolved"], ["V05", "AlreadyResolved"], ["V06", "AlreadyResolved"], ["V08", "ConstraintSeeds"]] as const) {
    assert.equal(byId(id).category, "REFUSED", id);
    assert.ok(byId(id).observed.startsWith(err), `${id}: ${byId(id).observed}`);
  }
  assert.equal(byId("O01").category, "FLAGGED");
  assert.equal(byId("V09").category, "FLAGGED");
});

test("no unexpected results: every attack matched its prediction", () => {
  assert.deepEqual(results.attacks.filter((a) => !a.expectationMet).map((a) => a.id), []);
});

test("the bench refuses to run on a fixture hash mismatch", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bench-fixtures-"));
  try {
    for (const f of fs.readdirSync(FIXTURE_DIR).filter((n) => n.endsWith(".so"))) fs.copyFileSync(path.join(FIXTURE_DIR, f), path.join(dir, f));
    assert.doesNotThrow(() => verifyFixtures(dir));
    const p = path.join(dir, "pm_amm.so");
    const b = fs.readFileSync(p);
    b[100] ^= 1;
    fs.writeFileSync(p, b);
    assert.throws(() => verifyFixtures(dir), /hash mismatch/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
