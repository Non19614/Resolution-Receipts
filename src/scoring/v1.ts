/**
 * FROZEN: scoring method v1. Do not edit.
 *
 * Every score anchored with method_version = 1 (and every snapshot under docs/results/scores/
 * with result.methodVersion = 1) is recomputed by exactly this file. test/frozen-v1.test.ts pins the
 * sha256 of this file and re-checks every published v1 snapshot, so any edit fails the test suite.
 * Changes to scoring belong in a new version (v2 is src/scoring/v2.ts). The only difference from the
 * M1 source is the import path of ../hash and this header.
 */
/**
 * Resolution-risk scorer.
 *
 * METHOD_VERSION 1 is the crude M1 method: transparent keyword and structure
 * checks plus fixed per-venue priors. It is deterministic: the score depends
 * only on the `ScoreInput` object (including `observedAt`), never on the clock
 * or the network, so anyone holding the input snapshot can recompute it.
 * M2 replaces the priors and keyword lists with a documented, tested method.
 *
 * Every sub-score is a RISK from 0 (no concern) to 100 (severe concern).
 */
import { canonicalJson, sha256, sha256Hex } from "../hash";

export const METHOD_VERSION = 1;

export const SUBSCORE_KEYS = ["wording", "sources", "oracle", "disputeHistory", "settlementDelay"] as const;
export type SubscoreKey = (typeof SUBSCORE_KEYS)[number];

export interface PythOracleInput {
  kind: "pyth";
  feedId: string;
  windowSecs: number;
  maxConfBps: number;
  /** Latest observed update of the feed at `observedAt`. */
  lastPublishTime: number;
  lastPrice: string;
  lastConf: string;
  expo: number;
}

export interface ScoreInput {
  /** Stable identifier: `jup:<marketId>` or `rt:<pm-AMM market address>`. */
  subject: string;
  /** Who runs resolution: "polymarket" (UMA optimistic oracle), "kalshi", "resolution-trust" (committed Pyth rule). */
  venue: string;
  title: string;
  eventTitle?: string;
  rules: string;
  status: string;
  closeTime: number | null;
  resolveAt: number | null;
  oracle?: PythOracleInput;
  /** Unix seconds when these inputs were observed. */
  observedAt: number;
}

export interface Finding {
  subscore: SubscoreKey;
  points: number;
  why: string;
}

/**
 * How the total splits between the venue-level prior (the same for every
 * market on that venue) and what this market's own rules and data add.
 * venuePrior + marketSpecific equals the unrounded total.
 */
export interface ScoreBreakdown {
  venue: string;
  venueLabel: string;
  venuePrior: { dispute: number; delay: number; points: number };
  marketSpecific: { wording: number; sources: number; oracle: number; delayAdjustment: number; points: number };
  unroundedTotal: number;
}

export class MissingDataError extends Error {
  constructor(public readonly missing: string[]) {
    super(`cannot score: missing ${missing.join(", ")}`);
  }
}

/** Fields without which a score would look confident but mean nothing. Scoring refuses rather than guessing. */
export function missingData(input: ScoreInput): string[] {
  const m: string[] = [];
  if (!input.subject?.trim()) m.push("subject");
  if (!input.venue?.trim()) m.push("venue");
  if (!input.rules?.trim()) m.push("rules text");
  if (input.closeTime === null || input.closeTime === undefined || !Number.isFinite(input.closeTime)) m.push("close time");
  if (!Number.isFinite(input.observedAt)) m.push("observation time");
  if (input.oracle) {
    const o = input.oracle;
    if (!/^[0-9a-f]{64}$/.test(o.feedId ?? "")) m.push("oracle feed id");
    if (!Number.isFinite(o.lastPublishTime)) m.push("oracle publish time");
    if (!/^-?\d+$/.test(o.lastPrice ?? "") || !/^\d+$/.test(o.lastConf ?? "")) m.push("oracle price/confidence");
  }
  return m;
}

export interface ScoreResult {
  methodVersion: number;
  subject: string;
  score: number;
  band: "low" | "medium" | "high";
  subscores: Record<SubscoreKey, number>;
  breakdown: ScoreBreakdown;
  findings: Finding[];
  inputsHash: string;
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/** Phrases that leave the outcome to someone's judgement. Weight = risk points. */
const VAGUE_PHRASES: [RegExp, number, string][] = [
  [/consensus of credible reporting/i, 25, "outcome rests on a 'consensus of credible reporting'"],
  [/credible (reporting|sources)/i, 15, "relies on unnamed 'credible' sources"],
  [/(sole|its|their) discretion/i, 20, "a party decides at its discretion"],
  [/\bclarif(y|ication)/i, 10, "rules anticipate later clarification"],
  [/\bambigu/i, 10, "rules mention ambiguity"],
  [/\b(substantially|significant(ly)?|materially)\b/i, 10, "uses an undefined degree word"],
  [/\b(officially|formally)\b/i, 5, "depends on what counts as official"],
  [/\bwidely reported\b/i, 10, "depends on what is 'widely reported'"],
  [/\b(approximately|around|roughly|about)\b/i, 5, "uses an approximate quantity"],
  [/\b(deemed|considered to be|in the spirit)\b/i, 8, "uses an interpretive test"],
  [/\b(says?|mentions?|announces?|tweets?)\b/i, 8, "outcome depends on someone's speech or announcement"],
];

const MONTHS = /(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}/i;
const ISO_DATE = /\b\d{4}-\d{2}-\d{2}(?=T|\b)/;
const CLOCK = /\b\d{1,2}(:\d{2})?\s*(am|pm)?\s*(et|est|edt|utc|gmt|pt)\b|\b\d{2}:\d{2}(:\d{2})?\s*z?\b/i;
const URL_RE = /https?:\/\/[^\s)"']+/gi;

/**
 * UNSOURCED PRIORS (v1). These per-venue numbers are judgement calls made for
 * M1, not measurements: no dispute statistics were used to set them. They are
 * printed as "unsourced prior" in every score and listed in LIMITS.md. M2
 * replaces them with figures derived from cited, original-source data.
 */
export const VENUE_PRIOR: Record<string, { dispute: number; delay: number; label: string }> = {
  polymarket: { dispute: 60, delay: 45, label: "UMA optimistic oracle: token-holder vote on dispute" },
  kalshi: { dispute: 30, delay: 30, label: "exchange-determined outcome under its rulebook" },
  "resolution-trust": { dispute: 10, delay: 5, label: "committed Pyth rule, permissionless on-chain settlement" },
};
export const UNKNOWN_VENUE = { dispute: 70, delay: 50, label: "unknown resolution method" };

function wording(input: ScoreInput, out: Finding[]): number {
  let r = 10;
  const t = input.rules;
  for (const [re, pts, why] of VAGUE_PHRASES) {
    if (re.test(t)) {
      r += pts;
      out.push({ subscore: "wording", points: pts, why });
    }
  }
  if (!(MONTHS.test(t) || ISO_DATE.test(t))) {
    r += 20;
    out.push({ subscore: "wording", points: 20, why: "no explicit calendar date in the rules" });
  }
  if (t.trim().length < 120) {
    r += 20;
    out.push({ subscore: "wording", points: 20, why: "rules are very short" });
  }
  if (input.oracle) {
    r -= 10;
    out.push({ subscore: "wording", points: -10, why: "outcome is a numeric comparison against a named feed" });
  }
  return clamp(r);
}

function sources(input: ScoreInput, out: Finding[]): number {
  if (input.oracle) {
    out.push({ subscore: "sources", points: 5, why: `single machine source: Pyth feed ${input.oracle.feedId.slice(0, 8)}…` });
    return 5;
  }
  const urls = new Set((input.rules.match(URL_RE) ?? []).map((u) => u.replace(/[.,;]+$/, "")));
  const hosts = new Set([...urls].map((u) => { try { return new URL(u).host; } catch { return u; } }));
  let r: number;
  if (hosts.size === 0) {
    r = 70;
    out.push({ subscore: "sources", points: 70, why: "no source URL named in the rules" });
  } else if (hosts.size === 1) {
    r = 35;
    out.push({ subscore: "sources", points: 35, why: `one named source host (${[...hosts][0]})` });
  } else {
    r = 20;
    out.push({ subscore: "sources", points: 20, why: `${hosts.size} named source hosts` });
  }
  const crowdSourced = /consensus of credible reporting|credible (reporting|sources)/i.test(input.rules);
  if (crowdSourced) {
    r += 20;
    out.push({ subscore: "sources", points: 20, why: "the source is a judgement over unnamed reporting" });
  } else if (/resolution source/i.test(input.rules)) {
    r -= 10;
    out.push({ subscore: "sources", points: -10, why: "rules name an explicit resolution source" });
  }
  if (/\.gov\b|official website/i.test(input.rules)) {
    r -= 5;
    out.push({ subscore: "sources", points: -5, why: "an official or government source is named" });
  }
  return clamp(r);
}

function oracle(input: ScoreInput, out: Finding[]): number {
  const o = input.oracle;
  if (!o) {
    let r = 50;
    out.push({ subscore: "oracle", points: 50, why: "no on-chain oracle; a person reads the source" });
    if (CLOCK.test(input.rules)) {
      r -= 15;
      out.push({ subscore: "oracle", points: -15, why: "rules fix a clock time for the observation" });
    }
    return clamp(r);
  }
  const age = Math.max(0, input.observedAt - o.lastPublishTime);
  // Fresh if the feed updated well inside the settlement window.
  const freshness = clamp((age / Math.max(1, o.windowSecs)) * 100);
  out.push({ subscore: "oracle", points: freshness / 2, why: `feed last updated ${age}s before observation (window ${o.windowSecs}s)` });
  const confBps = Number((BigInt(o.lastConf) * 10_000n) / (BigInt(o.lastPrice) > 0n ? BigInt(o.lastPrice) : 1n));
  const confUse = clamp((confBps / Math.max(1, o.maxConfBps)) * 100);
  out.push({ subscore: "oracle", points: confUse / 4, why: `confidence ${confBps} bps of price vs limit ${o.maxConfBps} bps` });
  const windowRisk = o.windowSecs > 300 ? 15 : 0;
  if (windowRisk) out.push({ subscore: "oracle", points: windowRisk, why: "wide window lets the settler pick among many prices" });
  return clamp(freshness / 2 + confUse / 4 + windowRisk);
}

function disputeHistory(input: ScoreInput, out: Finding[]): number {
  const p = VENUE_PRIOR[input.venue] ?? UNKNOWN_VENUE;
  out.push({ subscore: "disputeHistory", points: p.dispute, why: `unsourced v1 venue prior: ${p.label}` });
  return clamp(p.dispute);
}

function settlementDelay(input: ScoreInput, out: Finding[]): number {
  const p = VENUE_PRIOR[input.venue] ?? UNKNOWN_VENUE;
  let r = p.delay;
  out.push({ subscore: "settlementDelay", points: p.delay, why: `unsourced v1 venue prior: ${p.label}` });
  if (input.oracle) {
    const extra = clamp((input.oracle.windowSecs / 3600) * 50);
    r += extra;
    if (extra) out.push({ subscore: "settlementDelay", points: extra, why: `settlement window ${input.oracle.windowSecs}s` });
  } else {
    if (/may resolve as soon as/i.test(input.rules)) {
      r -= 5;
      out.push({ subscore: "settlementDelay", points: -5, why: "rules allow resolution as soon as the result is known" });
    }
    if (/\b(postponed|delayed|extended|rescheduled)\b/i.test(input.rules)) {
      r += 10;
      out.push({ subscore: "settlementDelay", points: 10, why: "rules anticipate postponement or extension" });
    }
  }
  return clamp(r);
}

export const inputsHash = (input: ScoreInput): string => sha256Hex(canonicalJson(input));
export const subjectHash = (subject: string): Buffer => sha256(subject);

export function score(input: ScoreInput): ScoreResult {
  const missing = missingData(input);
  if (missing.length) throw new MissingDataError(missing);
  const findings: Finding[] = [];
  const subscores: Record<SubscoreKey, number> = {
    wording: wording(input, findings),
    sources: sources(input, findings),
    oracle: oracle(input, findings),
    disputeHistory: disputeHistory(input, findings),
    settlementDelay: settlementDelay(input, findings),
  };
  const n = SUBSCORE_KEYS.length;
  const unrounded = SUBSCORE_KEYS.reduce((s, k) => s + subscores[k], 0) / n;
  const total = clamp(unrounded);
  const prior = VENUE_PRIOR[input.venue] ?? UNKNOWN_VENUE;
  const delayAdjustment = subscores.settlementDelay - prior.delay;
  const breakdown: ScoreBreakdown = {
    venue: input.venue,
    venueLabel: prior.label,
    venuePrior: { dispute: subscores.disputeHistory, delay: prior.delay, points: (subscores.disputeHistory + prior.delay) / n },
    marketSpecific: {
      wording: subscores.wording,
      sources: subscores.sources,
      oracle: subscores.oracle,
      delayAdjustment,
      points: (subscores.wording + subscores.sources + subscores.oracle + delayAdjustment) / n,
    },
    unroundedTotal: unrounded,
  };
  return {
    methodVersion: METHOD_VERSION,
    subject: input.subject,
    score: total,
    band: total < 34 ? "low" : total < 67 ? "medium" : "high",
    subscores,
    breakdown,
    findings,
    inputsHash: inputsHash(input),
  };
}
