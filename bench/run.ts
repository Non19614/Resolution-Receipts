/** npm run bench: run the attacks, print the table, write docs/results/bench.json and docs/bench.md. */
import fs from "node:fs";
import path from "node:path";
import { renderDoc, renderTable, runBench, toJson } from "./bench";

const root = path.join(__dirname, "..");
const started = Date.now();
const results = runBench();
console.log(renderTable(results));
const json = toJson(results);
fs.mkdirSync(path.join(root, "docs/results"), { recursive: true });
fs.mkdirSync(path.join(root, "web/public"), { recursive: true });
fs.writeFileSync(path.join(root, "docs/results/bench.json"), json);
fs.writeFileSync(path.join(root, "web/public/bench.json"), json);
fs.writeFileSync(path.join(root, "docs/bench.md"), renderDoc(results));
console.log(`\nwrote docs/results/bench.json, web/public/bench.json and docs/bench.md (${((Date.now() - started) / 1000).toFixed(1)}s)`);
