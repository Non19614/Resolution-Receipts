import fs from "node:fs";
import path from "node:path";
import type { AnyResult, ScoreInput } from "./scorer";
import type { PriceRuleParams } from "./rules";

export const ROOT = path.resolve(__dirname, "..");
export const RESULTS = path.join(ROOT, "docs/results");
export const SCORES = path.join(RESULTS, "scores");
export const MARKETS = path.join(ROOT, "docs/markets");

const slug = (subject: string) => subject.replace(/[^A-Za-z0-9_.-]+/g, "_");

export interface ScoreSnapshot {
  input: ScoreInput;
  result: AnyResult;
  anchor?: { tx: string; account: string; anchorer: string; cluster: "devnet" };
}

export function saveSnapshot(s: ScoreSnapshot): string {
  const dir = path.join(SCORES, slug(s.input.subject));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${s.result.inputsHash}.json`);
  fs.writeFileSync(file, JSON.stringify(s, null, 2) + "\n");
  return path.relative(ROOT, file);
}

export function loadSnapshot(subject: string, inputsHash: string): ScoreSnapshot | null {
  const file = path.join(SCORES, slug(subject), `${inputsHash}.json`);
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as ScoreSnapshot) : null;
}

export interface MarketDoc {
  pmMarket: string;
  record: string;
  marketId: string;
  name: string;
  rule: Omit<PriceRuleParams, "strike"> & { strike: string };
  /** 1 = frozen legacy text (first submitted wins), 2 = earliest wins. Absent in markets created before M2 (= 1). */
  rulesVersion?: 1 | 2;
  rulesText: string;
  sources: unknown;
  rulesHash: string;
  sourcesHash: string;
  initialPriceBps: number;
  depositUsdc: number;
  txs: Record<string, string>;
}

export function saveMarketDoc(d: MarketDoc): string {
  fs.mkdirSync(MARKETS, { recursive: true });
  const file = path.join(MARKETS, `${d.pmMarket}.json`);
  fs.writeFileSync(file, JSON.stringify(d, null, 2) + "\n");
  return path.relative(ROOT, file);
}

export function loadMarketDoc(pmMarket: string): MarketDoc {
  const file = path.join(MARKETS, `${pmMarket}.json`);
  if (!fs.existsSync(file)) throw new Error(`missing ${path.relative(ROOT, file)} (rules document for this market)`);
  return JSON.parse(fs.readFileSync(file, "utf8")) as MarketDoc;
}

export function appendLog(name: string, entry: unknown) {
  fs.mkdirSync(RESULTS, { recursive: true });
  fs.appendFileSync(path.join(RESULTS, name), JSON.stringify(entry) + "\n");
}
