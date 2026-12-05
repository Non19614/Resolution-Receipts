/**
 * Recomputes the v2 Polymarket figures over DISTINCT markets, to measure the effect of the duplicate rows found during M3
 * (the collector's one-day slices include both endpoints, so midnight-UTC end dates were collected twice).
 * Writes docs/results/m3/priors-deduplicated.json. It does not change data/priors-v2.json (frozen).
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { computePriors } from "../src/priors";
import frozen from "../data/priors-v2.json";

const raw = zlib.gunzipSync(fs.readFileSync(path.resolve(__dirname, "../data/polymarket-closed.jsonl.gz"))).toString("utf8").split("\n").filter(Boolean);
const seen = new Set<string>();
const distinct = raw.filter((l) => { const id = JSON.parse(l).id; if (seen.has(id)) return false; seen.add(id); return true; });
const fixed = computePriors(Buffer.from(distinct.join("\n") + "\n"));
const f = frozen.polymarket, c = fixed.polymarket;
const out = {
  note: "Frozen v2 priors were computed over rows that include duplicates. This is the same computation over distinct markets. data/priors-v2.json is NOT changed: v2 anchors must stay verifiable, so the correction belongs in a new method version.",
  rawRows: raw.length, distinctMarkets: distinct.length, duplicateRows: raw.length - distinct.length,
  frozenV2: { umaResolved: f.umaResolved, disputed: f.disputed, disputeRate: f.disputeRate, wilson95: f.wilson95, delayHoursP50: f.delayHoursP50, delayHoursP90: f.delayHoursP90 },
  deduplicated: { umaResolved: c.umaResolved, disputed: c.disputed, disputeRate: c.disputeRate, wilson95: c.wilson95, delayHoursP50: c.delayHoursP50, delayHoursP90: c.delayHoursP90 },
  effectOnVenueBases: {
    frozenDisputeBase: (f.disputeRate / 0.05) * 100, correctedDisputeBase: (c.disputeRate / 0.05) * 100,
    frozenDelayBase: (f.delayHoursP90 / 168) * 100, correctedDelayBase: (c.delayHoursP90 / 168) * 100,
  },
};
fs.mkdirSync(path.resolve(__dirname, "../docs/results/m3"), { recursive: true });
fs.writeFileSync(path.resolve(__dirname, "../docs/results/m3/priors-deduplicated.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
