/**
 * Method v1 is frozen. Every score anchored with method_version = 1 must keep recomputing exactly.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { rescoreSnapshot } from "../src/cli/rescore";
import { score as scoreV1, type ScoreInput as InputV1 } from "../src/scoring/v1";
import type { ScoreSnapshot } from "../src/store";

/** sha256 of src/scoring/v1.ts. Changing v1 changes this and fails the test: put new behaviour in a new version. */
const V1_SHA256 = "c7bed752211f625bf01866019a1977ef248b0549bf5f46851c551e129ccdf4b7";

test("src/scoring/v1.ts is byte-for-byte the frozen file", () => {
  const got = createHash("sha256").update(fs.readFileSync(path.join(__dirname, "../src/scoring/v1.ts"))).digest("hex");
  assert.equal(got, V1_SHA256, "v1 was edited; v1 is immutable");
});

function snapshots(dir: string): { file: string; snap: ScoreSnapshot }[] {
  const root = path.join(__dirname, "..", dir);
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).flatMap((d) => {
    const sub = path.join(root, d);
    return fs.statSync(sub).isDirectory() ? fs.readdirSync(sub).filter((f) => f.endsWith(".json")).map((f) => ({ file: path.join(sub, f), snap: JSON.parse(fs.readFileSync(path.join(sub, f), "utf8")) as ScoreSnapshot })) : [];
  });
}

test("every published v1 snapshot still recomputes to its stored score and sub-scores", () => {
  const v1 = snapshots("docs/results/scores").filter((x) => x.snap.result.methodVersion === 1);
  assert.ok(v1.length >= 10, `expected the M1 snapshots, found ${v1.length}`);
  for (const { file, snap } of v1) {
    const r = rescoreSnapshot(snap);
    assert.ok(r.hashOk && r.sameTwice && r.matchesStored, `${file}: v1 no longer reproduces its stored result`);
  }
});

test("v1 behaviour is unchanged on the cases it was built for", () => {
  const input: InputV1 = {
    subject: "jup:T", venue: "polymarket", title: "t",
    rules: "Resolves Yes if X happens by December 31, 2026, 11:59 PM ET. The resolution source will be a consensus of credible reporting.",
    status: "open", closeTime: 1_798_761_540, resolveAt: null, observedAt: 1_796_000_000,
  };
  const r = scoreV1(input);
  // Derived by hand from the v1 rules: wording 10+25+15=50 (date present, 125 chars); sources 70 (no URL)+20 (crowd judgement)=90;
  // oracle 50-15 (clock time "11:59 PM ET")=35; dispute prior 60; delay prior 45; (50+90+35+60+45)/5=56.
  assert.deepEqual([r.score, ...Object.values(r.subscores)], [56, 50, 90, 35, 60, 45]);
  // v1's known miss, kept on purpose so old anchors stay recomputable: abbreviated months are not dates.
  const abbrev = scoreV1({ ...input, rules: "If OpenAI announces that they have attained AGI by Dec 31, 2029, then the market resolves to Yes. Source: https://example.com/news" });
  assert.ok(abbrev.findings.some((f) => /no explicit calendar date/.test(f.why)));
});
