/**
 * Method v2 is frozen for the M3 validation: the code, the sourced figures and every venue-to-points
 * mapping were fixed BEFORE any validation market was scored (docs/validation/FREEZE.md). Editing any of these
 * means a new method version (v3), never a quiet change to v2.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import * as v2 from "../src/scoring/v2";

const sha = (rel: string) => createHash("sha256").update(fs.readFileSync(path.join(__dirname, "..", rel))).digest("hex");

const FROZEN = {
  "src/scoring/v2.ts": "a3f855b2a4355dd5680aed666a3580c1fc8bce464a784f2c9b997a7748d251a5",
  "data/priors-v2.json": "ceeada5978b6755ee4d58cf62e99b489ed5efd1ef0c74e143798a2686fb6a89e",
} as const;
const OPTIONAL_RAW = {
  "data/polymarket-closed.jsonl.gz": "3d72d862fb5e44db1f481f32d97af96c55837dcced9ad631477c1647cf0c0d56",
} as const;

test("v2 code and priors are byte-for-byte the frozen files", () => {
  for (const [file, hash] of Object.entries(FROZEN)) assert.equal(sha(file), hash, `${file} changed after the freeze`);
  for (const [file, hash] of Object.entries(OPTIONAL_RAW)) {
    if (fs.existsSync(path.join(__dirname, "..", file))) assert.equal(sha(file), hash, `${file} changed after the freeze`);
  }
});

test("the venue-to-points mappings and thresholds are the ones fixed before validation", () => {
  assert.equal(v2.DISPUTE_RATE_FOR_MAX_RISK, 0.05);
  assert.equal(v2.DELAY_HOURS_FOR_MAX_RISK, 168);
  assert.equal(v2.OBSERVED_DISPUTE_RISK, 80);
  assert.equal(v2.DISPUTE_STEP, 5);
  assert.equal(v2.RT_DELAY_SECS_FOR_MAX_RISK, 3600);
  assert.equal(v2.BAND_MEDIUM_FROM, 34);
  assert.equal(v2.BAND_HIGH_FROM, 67);
  assert.deepEqual(v2.WEIGHTS, { wording: 1, sources: 1, oracle: 1, disputeHistory: 1, settlementDelay: 1 });
  assert.equal(v2.VAGUE_PHRASES.length, 11);
});
