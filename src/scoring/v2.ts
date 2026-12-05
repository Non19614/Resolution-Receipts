/**
 * Resolution-risk scoring method v2. Documented in docs/method.md; every constant below is listed there.
 *
 * Deterministic: the result depends only on the `ScoreInputV2` object and on the committed
 * `data/priors-v2.json` (pinned by sha256 in `PRIORS_SHA256` and in every result), never on the clock
 * or the network. Anyone holding an input snapshot recomputes the same score.
 *
 * Every sub-score is a RISK from 0 (no concern) to 100 (severe concern), or `null` when there is no
 * sourced data for it. Null sub-scores are excluded and the remaining weights renormalized.
 *
 * v1 (src/scoring/v1.ts) is frozen and untouched; v2 shares only the hashing helpers with it.
 */
import { canonicalJson, sha256Hex } from "../hash";
import { MissingDataError } from "./v1";
import priors from "../../data/priors-v2.json";

export const METHOD_VERSION = 2;
export const SUBSCORE_KEYS = ["wording", "sources", "oracle", "disputeHistory", "settlementDelay"] as const;
export type SubscoreKey = (typeof SUBSCORE_KEYS)[number];

/** Equal weights. A null sub-score drops out and the others are renormalized by the weights that remain. */
export const WEIGHTS: Record<SubscoreKey, number> = { wording: 1, sources: 1, oracle: 1, disputeHistory: 1, settlementDelay: 1 };

// ---------------------------------------------------------------------------------------------
// Conventions that turn sourced figures into risk points. They are choices, not measurements, and
// are listed in docs/method.md. M3 tests whether the resulting scores separate disputed markets.
// ---------------------------------------------------------------------------------------------
/** A venue where this share of markets was disputed scores 100 on the venue-level dispute base. */
export const DISPUTE_RATE_FOR_MAX_RISK = 0.05;
/** A venue whose 90th-percentile settlement delay is this many hours scores 100 on the delay base. */
export const DELAY_HOURS_FOR_MAX_RISK = 168;
/** A market that has itself been disputed scores at least this, plus DISPUTE_STEP per extra dispute. */
export const OBSERVED_DISPUTE_RISK = 80;
export const DISPUTE_STEP = 5;
/** A committed-rule market whose settlement takes this long scores 100 on settlement delay. */
export const RT_DELAY_SECS_FOR_MAX_RISK = 3600;

export const BAND_MEDIUM_FROM = 34;
export const BAND_HIGH_FROM = 67;

/** Oracle check thresholds (seconds, bps). */
export const ORACLE = {
  freshOkSecs: 60,
  freshFailSecs: 180,
  windowOkSecs: 120,
  windowFailSecs: 600,
  /** Devnet push feed updates about every 40 s (docs/results/m2/pyth-push-cadence.txt): a shorter window may hold no update. */
  windowMinSecs: 60,
  confWarnRatio: 0.5,
  points: { freshWarn: 15, freshFail: 35, windowWarn: 10, windowFail: 25, confWarn: 15, confFail: 35, feedFail: 50, selectionWarn: 20 },
} as const;

export const PRIORS_SHA256 = sha256Hex(canonicalJson(priors));

// ---------------------------------------------------------------------------------------------

export interface OracleInputV2 {
  kind: "pyth";
  /** Feed the rules commit to (hex, 32 bytes). */
  feedId: string;
  /** Feed of the account the product actually reads (hex, 32 bytes). */
  observedFeedId: string;
  windowSecs: number;
  maxConfBps: number;
  /** "earliest-in-window": earliest valid update wins (evidence flow). "first-submitted": first valid update wins (legacy). */
  selection: "earliest-in-window" | "first-submitted";
  /** Seconds after the window before the market can be finalized (0 for the legacy flow). */
  finalizeDelaySecs: number;
  /** Latest update of the observed feed at `observedAt`. */
  lastPublishTime: number;
  lastPrice: string;
  lastConf: string;
  expo: number;
}

export interface ScoreInputV2 {
  /** Stable identifier: `jup:<marketId>` or `rt:<pm-AMM market address>`. */
  subject: string;
  /** "polymarket", "kalshi" or "resolution-trust"; anything else has no venue figures. */
  venue: string;
  title: string;
  eventTitle?: string;
  rules: string;
  status: string;
  closeTime: number | null;
  resolveAt: number | null;
  oracle?: OracleInputV2;
  /**
   * Polymarket only: this market's own UMA status history from Polymarket's API
   * (`umaResolutionStatuses`, e.g. ["proposed","disputed"]). null/undefined = not looked up.
   */
  umaStatuses?: string[] | null;
  /** Unix seconds when these inputs were observed. */
  observedAt: number;
}

export interface Finding {
  subscore: SubscoreKey;
  points: number;
  why: string;
}

export interface OracleCheck {
  id: "feed-match" | "freshness" | "window" | "confidence" | "selection";
  status: "pass" | "warn" | "fail";
  points: number;
  detail: string;
}

export interface ScoreBreakdownV2 {
  venue: string;
  /** Part of the total that comes from sourced venue-level figures (same for every market on the venue). */
  venueLevel: { points: number; sources: string[] };
  /** Part that comes from this market's own rules, data and oracle checks. */
  marketSpecific: { points: number };
  unroundedTotal: number;
}

export interface ScoreResultV2 {
  methodVersion: 2;
  subject: string;
  score: number;
  band: "low" | "medium" | "high";
  subscores: Record<SubscoreKey, number | null>;
  /** Why a sub-score is null. */
  unavailable: Partial<Record<SubscoreKey, string>>;
  coverage: { available: number; of: number };
  breakdown: ScoreBreakdownV2;
  oracleChecks: OracleCheck[];
  findings: Finding[];
  inputsHash: string;
  priorsSha256: string;
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
const clampF = (n: number) => Math.max(0, Math.min(100, n));

// ---------------------------------------------------------------------------------------------
// Text rules. Each phrase carries the reason it is a risk; docs/method.md reproduces this table.
// ---------------------------------------------------------------------------------------------
export const VAGUE_PHRASES: { re: RegExp; points: number; reason: string }[] = [
  { re: /consensus of credible reporting/i, points: 25, reason: "the outcome is whatever a reader concludes from unnamed reporting, so two honest resolvers can disagree" },
  { re: /credible (reporting|sources)/i, points: 15, reason: "relies on sources the rules do not name" },
  { re: /(sole|its|their) discretion/i, points: 20, reason: "a named party decides, so there is no rule to check the outcome against" },
  { re: /\bclarif(y|ication)/i, points: 10, reason: "the rules reserve the right to change their meaning later" },
  { re: /\bambigu/i, points: 10, reason: "the rules themselves flag ambiguity" },
  { re: /\b(substantially|significant(ly)?|materially)\b/i, points: 10, reason: "a degree word with no number attached" },
  { re: /\b(officially|formally)\b/i, points: 5, reason: "depends on what counts as official" },
  { re: /\bwidely reported\b/i, points: 10, reason: "depends on how widely something must be reported" },
  { re: /\b(approximately|roughly|around)\b/i, points: 5, reason: "an approximate quantity with no tolerance stated" },
  { re: /\b(deemed|considered to be|in the spirit)\b/i, points: 8, reason: "an interpretive test instead of a checkable one" },
  { re: /\b(says?|mentions?|announces?|tweets?)\b/i, points: 8, reason: "the outcome depends on someone's words or announcement" },
];

const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
/** A calendar date in any common written form: 2026-12-31, December 31, Dec. 31, 31 December, 12/31/2026. */
export const DATE_RE = new RegExp(
  [
    "\\b\\d{4}-\\d{2}-\\d{2}",
    `\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`,
    `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b`,
    "\\b\\d{1,2}/\\d{1,2}/\\d{2,4}\\b",
  ].join("|"),
  "i",
);
const CLOCK = /\b\d{1,2}(:\d{2})?\s*(am|pm)?\s*(et|est|edt|utc|gmt|pt)\b|\b\d{2}:\d{2}(:\d{2})?\s*z?\b/i;
const FALLBACK = /\b(50-50|50\/50|n\/a|void(ed)?|cancel(l)?ed|if (no|neither)|otherwise)\b/i;
const URL_RE = /https?:\/\/[^\s)"']+/gi;
const CROWD = /consensus of credible reporting|credible (reporting|sources)/i;
const NAMED_DECIDER = /resolution source|according to|as reported by|data (from|provided by)/i;
/** Hosts that serve machine-readable oracle data. */
const MACHINE_HOSTS = /(^|\.)(chain\.link|pyth\.network)$/i;
/** Hosts of primary public authorities, by top-level domain. */
const AUTHORITY_HOST = /\.(gov|mil|int|edu)(\.[a-z]{2})?$/i;

export function hostsOf(rules: string): string[] {
  const hosts = new Set<string>();
  for (const raw of rules.match(URL_RE) ?? []) {
    const u = raw.replace(/[.,;]+$/, "");
    try {
      hosts.add(new URL(u).host.toLowerCase());
    } catch {
      hosts.add(u.toLowerCase());
    }
  }
  return [...hosts].sort();
}

// ---------------------------------------------------------------------------------------------

interface Sub {
  value: number | null;
  /** Portion of `value` that comes from sourced venue-level figures. */
  venueBase: number;
  na?: string;
  source?: string;
}

function wording(input: ScoreInputV2, out: Finding[]): Sub {
  let r = 10;
  const t = input.rules;
  for (const v of VAGUE_PHRASES) {
    if (v.re.test(t)) {
      r += v.points;
      out.push({ subscore: "wording", points: v.points, why: v.reason });
    }
  }
  if (!DATE_RE.test(t)) {
    r += 20;
    out.push({ subscore: "wording", points: 20, why: "no explicit calendar date in the rules" });
  }
  if (t.trim().length < 120) {
    r += 20;
    out.push({ subscore: "wording", points: 20, why: "rules are very short" });
  }
  if (FALLBACK.test(t)) {
    r -= 8;
    out.push({ subscore: "wording", points: -8, why: "rules say what happens when the event cannot be decided" });
  }
  if (input.oracle) {
    r -= 10;
    out.push({ subscore: "wording", points: -10, why: "outcome is a numeric comparison against a named feed" });
  }
  return { value: clamp(r), venueBase: 0 };
}

function sources(input: ScoreInputV2, out: Finding[]): Sub {
  if (input.oracle) {
    out.push({ subscore: "sources", points: 5, why: `single machine source: Pyth feed ${input.oracle.feedId.slice(0, 8)}…` });
    return { value: 5, venueBase: 0 };
  }
  const hosts = hostsOf(input.rules);
  let r: number;
  if (hosts.length === 0) {
    r = 70;
    out.push({ subscore: "sources", points: 70, why: "no source URL named in the rules" });
  } else if (hosts.length === 1) {
    r = 35;
    out.push({ subscore: "sources", points: 35, why: `one named source host (${hosts[0]})` });
  } else {
    r = 20;
    out.push({ subscore: "sources", points: 20, why: `${hosts.length} named source hosts` });
  }
  if (CROWD.test(input.rules)) {
    r += 20;
    out.push({ subscore: "sources", points: 20, why: "the source is a judgement over unnamed reporting" });
  } else if (NAMED_DECIDER.test(input.rules)) {
    r -= 10;
    out.push({ subscore: "sources", points: -10, why: "rules name the source that decides" });
  }
  if (hosts.some((h) => AUTHORITY_HOST.test(h))) {
    r -= 5;
    out.push({ subscore: "sources", points: -5, why: "a primary public authority (.gov, .mil, .int, .edu) is named" });
  }
  if (hosts.some((h) => MACHINE_HOSTS.test(h))) {
    r -= 15;
    out.push({ subscore: "sources", points: -15, why: "a machine-readable oracle source (Chainlink or Pyth) is named" });
  }
  return { value: clamp(r), venueBase: 0 };
}

export function oracleChecks(o: OracleInputV2, observedAt: number): OracleCheck[] {
  const P = ORACLE.points;
  const checks: OracleCheck[] = [];
  const matches = o.feedId === o.observedFeedId;
  checks.push({
    id: "feed-match",
    status: matches ? "pass" : "fail",
    points: matches ? 0 : P.feedFail,
    detail: matches ? "committed feed equals the feed read" : `committed feed ${o.feedId.slice(0, 8)}… but the account read carries ${o.observedFeedId.slice(0, 8)}…`,
  });
  const age = observedAt - o.lastPublishTime;
  const fStatus = age > ORACLE.freshFailSecs ? "fail" : age > ORACLE.freshOkSecs ? "warn" : "pass";
  checks.push({
    id: "freshness",
    status: fStatus,
    points: fStatus === "fail" ? P.freshFail : fStatus === "warn" ? P.freshWarn : 0,
    detail: `last update ${age}s before observation (pass ≤ ${ORACLE.freshOkSecs}s, fail > ${ORACLE.freshFailSecs}s)`,
  });
  const w = o.windowSecs;
  const wStatus = w > ORACLE.windowFailSecs ? "fail" : w > ORACLE.windowOkSecs || w < ORACLE.windowMinSecs ? "warn" : "pass";
  checks.push({
    id: "window",
    status: wStatus,
    points: wStatus === "fail" ? P.windowFail : wStatus === "warn" ? P.windowWarn : 0,
    detail:
      w < ORACLE.windowMinSecs
        ? `window ${w}s is shorter than ${ORACLE.windowMinSecs}s: the feed may hold no update in it`
        : `window ${w}s (pass ${ORACLE.windowMinSecs}–${ORACLE.windowOkSecs}s, fail > ${ORACLE.windowFailSecs}s)`,
  });
  const price = BigInt(o.lastPrice);
  const confBps = price > 0n ? Number((BigInt(o.lastConf) * 10_000n) / price) : Infinity;
  const ratio = confBps / Math.max(1, o.maxConfBps);
  const cStatus = ratio > 1 ? "fail" : ratio > ORACLE.confWarnRatio ? "warn" : "pass";
  checks.push({
    id: "confidence",
    status: cStatus,
    points: cStatus === "fail" ? P.confFail : cStatus === "warn" ? P.confWarn : 0,
    detail: `confidence ${Number.isFinite(confBps) ? confBps : "∞"} bps of price vs the ${o.maxConfBps} bps limit${cStatus === "fail" ? ": a settlement with this update would be rejected" : ""}`,
  });
  const early = o.selection === "earliest-in-window";
  checks.push({
    id: "selection",
    status: early ? "pass" : "warn",
    points: early ? 0 : P.selectionWarn,
    detail: early
      ? "the earliest in-window update wins, so a settler cannot choose among prices"
      : "the first valid in-window update submitted wins, so a settler can choose among prices",
  });
  return checks;
}

function oracle(input: ScoreInputV2, out: Finding[]): { sub: Sub; checks: OracleCheck[] } {
  const o = input.oracle;
  if (!o) {
    let r = 50;
    out.push({ subscore: "oracle", points: 50, why: "no on-chain oracle; a person reads the source" });
    if (hostsOf(input.rules).some((h) => MACHINE_HOSTS.test(h))) {
      r -= 20;
      out.push({ subscore: "oracle", points: -20, why: "the rules name a machine-readable oracle source" });
    }
    if (CLOCK.test(input.rules)) {
      r -= 15;
      out.push({ subscore: "oracle", points: -15, why: "rules fix a clock time for the observation" });
    }
    return { sub: { value: clamp(r), venueBase: 0 }, checks: [] };
  }
  const checks = oracleChecks(o, input.observedAt);
  for (const c of checks) if (c.points) out.push({ subscore: "oracle", points: c.points, why: `${c.id}: ${c.detail}` });
  return { sub: { value: clamp(checks.reduce((s, c) => s + c.points, 0)), venueBase: 0 }, checks };
}

interface VenueFigures {
  dispute: { base: number; source: string } | null;
  disputeNa: string;
  delay: { base: number; source: string } | null;
  delayNa: string;
}

/** Venue-level figures, only where `data/priors-v2.json` has them. */
export function venueFigures(venue: string): VenueFigures {
  if (venue === "polymarket") {
    const p = priors.polymarket;
    return {
      dispute: {
        base: clampF((p.disputeRate / DISPUTE_RATE_FOR_MAX_RISK) * 100),
        source: `Polymarket dispute rate ${(p.disputeRate * 100).toFixed(2)}% (${p.disputed} of ${p.umaResolved} UMA-resolved markets, ${p.window.from} to ${p.window.to})`,
      },
      disputeNa: "",
      delay: {
        base: clampF((p.delayHoursP90 / DELAY_HOURS_FOR_MAX_RISK) * 100),
        source: `Polymarket settlement delay p90 ${p.delayHoursP90.toFixed(1)} h (n=${p.delayN}, closedTime minus endDate)`,
      },
      delayNa: "",
    };
  }
  if (venue === "kalshi")
    return {
      dispute: null,
      disputeNa: "Kalshi publishes no dispute record that could be sourced",
      delay: null,
      delayNa: "no unbiased sample of Kalshi settlement times: the public settled-market listing is dominated by short contracts",
    };
  if (venue === "resolution-trust")
    return { dispute: null, disputeNa: "no dispute mechanism exists and no history: settlement is a committed rule", delay: null, delayNa: "" };
  return { dispute: null, disputeNa: `no sourced dispute data for venue "${venue}"`, delay: null, delayNa: `no sourced settlement data for venue "${venue}"` };
}

function disputeHistory(input: ScoreInputV2, out: Finding[]): Sub {
  const f = venueFigures(input.venue);
  if (!f.dispute) return { value: null, venueBase: 0, na: f.disputeNa };
  const base = f.dispute.base;
  out.push({ subscore: "disputeHistory", points: base, why: `venue base: ${f.dispute.source}` });
  const disputes = input.umaStatuses?.filter((s) => s === "disputed").length ?? 0;
  if (disputes > 0) {
    const observed = clampF(OBSERVED_DISPUTE_RISK + DISPUTE_STEP * (disputes - 1));
    out.push({ subscore: "disputeHistory", points: observed - base, why: `this market has been disputed ${disputes} time${disputes > 1 ? "s" : ""} (UMA status history ${JSON.stringify(input.umaStatuses)})` });
    return { value: clamp(Math.max(base, observed)), venueBase: Math.min(base, clampF(Math.max(base, observed))), source: f.dispute.source };
  }
  return { value: clamp(base), venueBase: base, source: f.dispute.source };
}

function settlementDelay(input: ScoreInputV2, out: Finding[]): Sub {
  const f = venueFigures(input.venue);
  if (input.oracle) {
    const secs = input.oracle.windowSecs + input.oracle.finalizeDelaySecs;
    const r = clampF((secs / RT_DELAY_SECS_FOR_MAX_RISK) * 100);
    out.push({ subscore: "settlementDelay", points: r, why: `settles ${secs}s after the event (window ${input.oracle.windowSecs}s + finalize delay ${input.oracle.finalizeDelaySecs}s)` });
    return { value: clamp(r), venueBase: 0 };
  }
  if (!f.delay) return { value: null, venueBase: 0, na: f.delayNa };
  let r = f.delay.base;
  out.push({ subscore: "settlementDelay", points: f.delay.base, why: `venue base: ${f.delay.source}` });
  if (/may resolve as soon as/i.test(input.rules)) {
    r -= 5;
    out.push({ subscore: "settlementDelay", points: -5, why: "rules allow resolution as soon as the result is known" });
  }
  if (/\b(postponed|delayed|extended|rescheduled)\b/i.test(input.rules)) {
    r += 10;
    out.push({ subscore: "settlementDelay", points: 10, why: "rules anticipate postponement or extension" });
  }
  return { value: clamp(r), venueBase: f.delay.base, source: f.delay.source };
}

/** Fields without which a score would look confident but mean nothing. Scoring refuses rather than guessing. */
export function missingData(input: ScoreInputV2): string[] {
  const m: string[] = [];
  if (!input.subject?.trim()) m.push("subject");
  if (!input.venue?.trim()) m.push("venue");
  if (!input.rules?.trim()) m.push("rules text");
  if (input.closeTime === null || input.closeTime === undefined || !Number.isFinite(input.closeTime)) m.push("close time");
  if (!Number.isFinite(input.observedAt)) m.push("observation time");
  const o = input.oracle;
  if (o) {
    const hex = /^[0-9a-f]{64}$/;
    if (!hex.test(o.feedId ?? "")) m.push("oracle feed id");
    if (!hex.test(o.observedFeedId ?? "")) m.push("observed oracle feed id");
    if (!Number.isFinite(o.lastPublishTime)) m.push("oracle publish time");
    if (!/^-?\d+$/.test(o.lastPrice ?? "") || !/^\d+$/.test(o.lastConf ?? "")) m.push("oracle price/confidence");
    if (!Number.isFinite(o.windowSecs) || !Number.isFinite(o.maxConfBps)) m.push("oracle window/confidence limit");
    if (o.selection !== "earliest-in-window" && o.selection !== "first-submitted") m.push("oracle selection rule");
    if (!Number.isFinite(o.finalizeDelaySecs)) m.push("oracle finalize delay");
  }
  return m;
}

export function score(input: ScoreInputV2): ScoreResultV2 {
  const missing = missingData(input);
  if (missing.length) throw new MissingDataError(missing);
  const findings: Finding[] = [];
  const ora = oracle(input, findings);
  const subs: Record<SubscoreKey, Sub> = {
    wording: wording(input, findings),
    sources: sources(input, findings),
    oracle: ora.sub,
    disputeHistory: disputeHistory(input, findings),
    settlementDelay: settlementDelay(input, findings),
  };
  const available = SUBSCORE_KEYS.filter((k) => subs[k].value !== null);
  const weight = available.reduce((s, k) => s + WEIGHTS[k], 0);
  // `available` is never empty: wording, sources and oracle always carry a value.
  const unrounded = available.reduce((s, k) => s + WEIGHTS[k] * (subs[k].value as number), 0) / weight;
  const venuePoints = available.reduce((s, k) => s + WEIGHTS[k] * subs[k].venueBase, 0) / weight;
  const total = clamp(unrounded);
  const subscores = Object.fromEntries(SUBSCORE_KEYS.map((k) => [k, subs[k].value])) as Record<SubscoreKey, number | null>;
  const unavailable: Partial<Record<SubscoreKey, string>> = {};
  for (const k of SUBSCORE_KEYS) if (subs[k].na) unavailable[k] = subs[k].na;
  return {
    methodVersion: 2,
    subject: input.subject,
    score: total,
    band: total < BAND_MEDIUM_FROM ? "low" : total < BAND_HIGH_FROM ? "medium" : "high",
    subscores,
    unavailable,
    coverage: { available: available.length, of: SUBSCORE_KEYS.length },
    breakdown: {
      venue: input.venue,
      venueLevel: { points: venuePoints, sources: available.map((k) => subs[k].source).filter((s): s is string => !!s) },
      marketSpecific: { points: unrounded - venuePoints },
      unroundedTotal: unrounded,
    },
    oracleChecks: ora.checks,
    findings,
    inputsHash: sha256Hex(canonicalJson(input)),
    priorsSha256: PRIORS_SHA256,
  };
}
