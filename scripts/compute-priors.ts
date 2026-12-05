/**
 * npx tsx scripts/compute-priors.ts : derives data/priors-v2.json from data/polymarket-closed.jsonl.gz
 * (or the uncompressed data/polymarket-closed.jsonl the collector writes, if present). See src/priors.ts.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { computePriors } from "../src/priors";

const dir = path.resolve(__dirname, "../data");
const plain = path.join(dir, "polymarket-closed.jsonl");
const raw = fs.existsSync(plain) ? fs.readFileSync(plain) : zlib.gunzipSync(fs.readFileSync(plain + ".gz"));
const out = computePriors(raw);
fs.writeFileSync(path.join(dir, "priors-v2.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out.polymarket, null, 2));
