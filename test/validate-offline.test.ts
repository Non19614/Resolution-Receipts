/**
 * `npm run validate` must work from a clean clone with no network and no keys (claims 5 and 6). This traces every module the command
 * can load and fails if any of them can reach the network, a wallet, or the chain.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const FORBIDDEN = [/@solana\//, /@anchor-lang\//, /@pm-amm\//, /\/chain$/, /\/jupiter$/, /\/inputs$/, /\/pyth$/, /\/config$/, /\/store$/, /node:http/, /node:https/, /node:net/, /node:child_process/];

function resolve(from: string, spec: string): string | null {
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(from), spec);
  for (const c of [base + ".ts", path.join(base, "index.ts")]) if (fs.existsSync(c)) return c;
  return fs.existsSync(base) ? base : null;
}

test("the validate command's whole import graph is offline and keyless", () => {
  const seen = new Set<string>(), bad: string[] = [];
  const walk = (file: string) => {
    if (seen.has(file) || !file.endsWith(".ts")) return;
    seen.add(file);
    const src = fs.readFileSync(file, "utf8");
    for (const m of src.matchAll(/(?:import|export)[^'"]*?from\s+["']([^"']+)["']|import\(["']([^"']+)["']\)|require\(["']([^"']+)["']\)/g)) {
      const spec = m[1] ?? m[2] ?? m[3];
      if (FORBIDDEN.some((f) => f.test(spec))) bad.push(`${path.relative(ROOT, file)} imports ${spec}`);
      const next = resolve(file, spec);
      if (next) walk(next);
    }
    assert.ok(!/\bfetch\(|process\.env\.(RT_|HOME)|XMLHttpRequest/.test(src), `${path.relative(ROOT, file)} uses the network or reads a key path`);
  };
  walk(path.join(ROOT, "src/cli/validate.ts"));
  assert.deepEqual(bad, []);
  assert.ok(seen.size >= 6, `only ${seen.size} modules traced`);
});
