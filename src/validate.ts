/**
 * Validation of the frozen scoring method v2 on the committed set (data/validation/), exactly as
 * docs/validation/PROTOCOL.md registers it. Pure and offline: no network, no keys, no clock. Same files in, same numbers out.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { scoreWith, type ScoreInput } from "./scorer";
import { VAGUE_PHRASES, venueFigures, BAND_MEDIUM_FROM, type ScoreResultV2 } from "./scoring/v2";
import priors from "../data/priors-v2.json";
import dedup from "../docs/results/m3/priors-deduplicated.json";

export const FLAG_THRESHOLD = BAND_MEDIUM_FROM; // 34, the frozen "medium" band
export const BASE_RATE: number = priors.polymarket.disputeRate; // 0.00783, the frozen figure
/** The dispute rate over distinct markets (docs/results/m3/priors-deduplicated.json), for the labelled sensitivity analysis only. */
export const CORRECTED_BASE_RATE: number = dedup.deduplicated.disputeRate;
export const BOOTSTRAP_ITERATIONS = 2000;
export const BOOTSTRAP_SEED = 20261205;

export interface SetRow {
  venue: "polymarket" | "kalshi";
  id: string;
  eventId: string;
  label: "disputed" | "clean";
  question: string;
  rulesText: string;
  endDate: string;
  split: "dev" | "test";
  editMarker?: boolean;
  source: { market: string | null; api: string; reports?: string[] };
}

export interface Scored extends SetRow {
  score: number;
  subscores: Record<string, number | null>;
  keywordHits: number;
  keywordScore: number;
  venueScore: number;
  findings: { subscore: string; points: number; why: string }[];
}

export function loadSet(dir = path.join(__dirname, "../data/validation")): SetRow[] {
  const read = (f: string): SetRow[] => zlib.gunzipSync(fs.readFileSync(path.join(dir, f))).toString("utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const rows = [...read("polymarket.jsonl.gz"), ...read("kalshi.jsonl.gz")];
  for (const r of rows) r.editMarker = r.editMarker ?? /\b(update|updated|clarification|clarified|clarify|note:|edit:)\b/i.test(r.rulesText);
  return rows;
}

/** Only what existed before the market resolved. The market's own UMA history (the label) is deliberately not passed. */
export function toInput(r: SetRow): ScoreInput {
  const close = Math.floor(Date.parse(r.endDate) / 1000);
  return { subject: `val:${r.venue}:${r.id}`, venue: r.venue, title: r.question, rules: r.rulesText, status: "closed", closeTime: close, resolveAt: null, observedAt: close };
}

export function score(rows: SetRow[]): Scored[] {
  return rows.map((r) => {
    const res = scoreWith(2, toInput(r)) as ScoreResultV2;
    const hits = VAGUE_PHRASES.filter((p) => p.re.test(r.rulesText));
    const vf = venueFigures(r.venue);
    const bases = [vf.dispute?.base, vf.delay?.base].filter((x): x is number => typeof x === "number");
    return {
      ...r,
      score: res.score,
      subscores: res.subscores,
      keywordHits: hits.length,
      keywordScore: hits.reduce((s, p) => s + p.points, 0),
      venueScore: bases.length ? bases.reduce((a, b) => a + b, 0) / bases.length : 0,
      findings: res.findings,
    };
  });
}

// ---------------------------------------------------------------------------------------------------------------------

export type Method = { id: string; label: string; score: (r: Scored) => number; flag: (r: Scored) => boolean };

export const METHODS: Method[] = [
  { id: "v2", label: "Frozen v2 score (flag at 34 or more)", score: (r) => r.score, flag: (r) => r.score >= FLAG_THRESHOLD },
  { id: "B0", label: "B0 no score (flags nothing)", score: () => 0, flag: () => false },
  { id: "B1", label: "B1 keyword-only wording check (flags 1+ vague phrase)", score: (r) => r.keywordScore, flag: (r) => r.keywordHits > 0 },
  { id: "B2", label: "B2 venue-only prior (flags at 34 or more)", score: (r) => r.venueScore, flag: (r) => r.venueScore >= FLAG_THRESHOLD },
  { id: "B2all", label: "B2' venue-only prior, flag everything", score: () => 1, flag: () => true },
];

/** P(random positive scores higher than random negative), ties count half. Undefined without both classes. */
export function auc(pos: number[], neg: number[]): number | null {
  if (!pos.length || !neg.length) return null;
  const all = [...pos.map((s) => ({ s, p: 1 })), ...neg.map((s) => ({ s, p: 0 }))].sort((a, b) => a.s - b.s);
  let rankSumPos = 0;
  for (let i = 0; i < all.length; ) {
    let j = i;
    while (j < all.length && all[j].s === all[i].s) j++;
    const avg = (i + 1 + j) / 2; // ranks i+1..j
    for (let k = i; k < j; k++) if (all[k].p) rankSumPos += avg;
    i = j;
  }
  return (rankSumPos - (pos.length * (pos.length + 1)) / 2) / (pos.length * neg.length);
}

export interface Metrics {
  positives: number;
  negatives: number;
  detection: number | null;
  falseAlarm: number | null;
  /** Precision if the set's class balance were the real base rate: TPR*pi / (TPR*pi + FPR*(1-pi)). */
  precisionAtBaseRate: number | null;
  /** Precision on this enriched sample, shown only to make clear why it is not used. */
  sampleFlagged: number;
  auc: number | null;
}

export function metrics(rows: Scored[], m: Method, pi = BASE_RATE): Metrics {
  const pos = rows.filter((r) => r.label === "disputed"), neg = rows.filter((r) => r.label === "clean");
  const tp = pos.filter(m.flag).length, fp = neg.filter(m.flag).length;
  const tpr = pos.length ? tp / pos.length : null, fpr = neg.length ? fp / neg.length : null;
  const denom = tpr !== null && fpr !== null ? tpr * pi + fpr * (1 - pi) : 0;
  return {
    positives: pos.length, negatives: neg.length, detection: tpr, falseAlarm: fpr,
    precisionAtBaseRate: tpr !== null && fpr !== null && denom > 0 ? (tpr * pi) / denom : null,
    sampleFlagged: tp + fp,
    auc: auc(pos.map(m.score), neg.map(m.score)),
  };
}

/**
 * SENSITIVITY ONLY, not the frozen method. Recomputes a Polymarket total as v2 would with the deduplicated venue figures
 * (what a v3 would do): only the two venue-base sub-scores change; the market-specific parts are taken from the frozen v2 result.
 * The delay adjustment of the rules (-5 / +10) is recovered from the frozen sub-score, whose base rounds to 19.
 */
export function correctedPriorsScore(r: Scored): number {
  if (r.venue !== "polymarket") return r.score;
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const oldDelayBase = Math.round((priors.polymarket.delayHoursP90 / 168) * 100);
  const adj = (r.subscores.settlementDelay as number) - oldDelayBase;
  const dispute = clamp((dedup.deduplicated.disputeRate / 0.05) * 100);
  const delay = clamp((dedup.deduplicated.delayHoursP90 / 168) * 100 + adj);
  const subs = [r.subscores.wording, r.subscores.sources, r.subscores.oracle].map((x) => x as number);
  return clamp((subs[0] + subs[1] + subs[2] + dispute + delay) / 5);
}
export const METHOD_CORRECTED: Method = { id: "v2-corrected-priors", label: "Sensitivity: v2 with deduplicated priors (a v3 candidate, not frozen v2)", score: correctedPriorsScore, flag: (r) => correctedPriorsScore(r) >= FLAG_THRESHOLD };

// --- event-clustered bootstrap -----------------------------------------------------------------------------------------

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface CI { estimate: number | null; lo: number | null; hi: number | null }
const pct = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.floor(q * s.length)))] : null; };

/** Resamples whole events (markets of one event stay together). `stats` returns named statistics for one resample. */
export function bootstrap(rows: Scored[], stats: (sample: Scored[]) => Record<string, number | null>, iterations = BOOTSTRAP_ITERATIONS, seed = BOOTSTRAP_SEED): Record<string, CI> {
  const byEvent = new Map<string, Scored[]>();
  for (const r of rows) (byEvent.get(`${r.venue}:${r.eventId}`) ?? byEvent.set(`${r.venue}:${r.eventId}`, []).get(`${r.venue}:${r.eventId}`)!).push(r);
  const events = [...byEvent.values()];
  const rng = mulberry32(seed);
  const point = stats(rows);
  const draws: Record<string, number[]> = Object.fromEntries(Object.keys(point).map((k) => [k, []]));
  for (let i = 0; i < iterations; i++) {
    const sample: Scored[] = [];
    for (let e = 0; e < events.length; e++) sample.push(...events[Math.floor(rng() * events.length)]);
    const s = stats(sample);
    for (const k of Object.keys(point)) if (s[k] !== null && s[k] !== undefined) draws[k].push(s[k] as number);
  }
  return Object.fromEntries(Object.keys(point).map((k) => [k, { estimate: point[k], lo: pct(draws[k], 0.025), hi: pct(draws[k], 0.975) }]));
}

/** Detection, false alarm, precision at the base rate and AUC with event-bootstrap intervals. */
export function metricsWithCI(rows: Scored[], m: Method) {
  return bootstrap(rows, (s) => { const x = metrics(s, m); return { detection: x.detection, falseAlarm: x.falseAlarm, precisionAtBaseRate: x.precisionAtBaseRate, auc: x.auc }; });
}

/** Paired bootstrap of AUC(a) - AUC(b) on the same resamples. */
export function aucDifference(rows: Scored[], a: Method, b: Method): CI {
  return bootstrap(rows, (s) => { const x = metrics(s, a).auc, y = metrics(s, b).auc; return { diff: x !== null && y !== null ? x - y : null }; }).diff;
}

/** Fixed in advance (PROTOCOL.md section 7): beats = the interval of the AUC difference excludes 0 on the positive side. */
export const beats = (ci: CI): boolean => ci.lo !== null && ci.lo > 0;
