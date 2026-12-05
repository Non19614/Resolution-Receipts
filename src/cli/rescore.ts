/**
 * npm run rescore -- SNAPSHOT_FILE [SNAPSHOT_FILE ...]
 * Re-scores saved input snapshots offline (no network) with the method version each snapshot was
 * produced with, and compares with the stored result. Same snapshot + same method version => same
 * score. v1 is frozen, so v1 snapshots keep recomputing exactly as they did in M1.
 */
import fs from "node:fs";
import { inputsHash, scoreWith, subscoreValues } from "../scorer";
import type { ScoreSnapshot } from "../store";
import { parseArgs, run } from "./args";

export function rescoreSnapshot(snap: ScoreSnapshot) {
  const version = snap.result.methodVersion;
  const a = scoreWith(version, snap.input);
  const b = scoreWith(version, JSON.parse(JSON.stringify(snap.input)));
  const sameTwice = JSON.stringify(a) === JSON.stringify(b);
  const hashOk = inputsHash(snap.input) === snap.result.inputsHash;
  const stored = subscoreValues(snap.result);
  const matchesStored = a.methodVersion === version && a.score === snap.result.score && subscoreValues(a).every((v, i) => v === stored[i]);
  return { result: a, sameTwice, hashOk, matchesStored };
}

const fmt = (xs: (number | null)[]) => xs.map((x) => x ?? "n/a").join(",");

if (require.main === module)
  run(async () => {
    const { pos } = parseArgs();
    if (!pos.length) throw new Error("usage: npm run rescore -- SNAPSHOT_FILE [...]");
    let bad = 0;
    for (const f of pos) {
      const snap = JSON.parse(fs.readFileSync(f, "utf8")) as ScoreSnapshot;
      const r = rescoreSnapshot(snap);
      const ok = r.sameTwice && r.hashOk && r.matchesStored;
      if (!ok) bad++;
      console.log(
        `${ok ? "SAME" : "DIFF"}  ${snap.input.subject}  v${snap.result.methodVersion} stored ${snap.result.score} [${fmt(subscoreValues(snap.result))}]` +
          `  recomputed ${r.result.score} [${fmt(subscoreValues(r.result))}]` +
          `  twice-identical=${r.sameTwice} inputs-hash=${r.hashOk ? "ok" : "BAD"}  ${f}`,
      );
    }
    if (bad) process.exitCode = 1;
  });
