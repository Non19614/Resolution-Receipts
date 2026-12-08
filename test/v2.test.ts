import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { computePriors } from "../src/priors";
import { sha256Hex, canonicalJson } from "../src/hash";
import { MissingDataError, subscoresForChain, subscoresFromChain, NA_SUBSCORE, scoreWith, SUBSCORE_KEYS, type ScoreInput } from "../src/scorer";
import { DATE_RE, ORACLE, PRIORS_SHA256, hostsOf, oracleChecks, score, venueFigures, type OracleInputV2 } from "../src/scoring/v2";
import priors from "../data/priors-v2.json";

/** Pinned: data/priors-v2.json is part of method v2. Changing it needs a new method version. */
const PINNED_PRIORS_SHA256 = "6e4fcffdb28ffc054610da73c6acec7f9e519e42b799edd0ad14ac32aa0a8d94";

const GOLDEN = path.join(__dirname, "golden");
const vectors = fs.readdirSync(GOLDEN).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(fs.readFileSync(path.join(GOLDEN, f), "utf8")));

test("golden vectors: at least 20 derived vectors, each reproduced exactly", () => {
  assert.ok(vectors.length >= 20, `${vectors.length} vectors`);
  assert.ok(vectors.filter((v) => v.kind === "derived").length >= 20);
  for (const v of vectors) {
    assert.equal(v.priorsSha256, PINNED_PRIORS_SHA256, `${v.name}: vector was made with other priors`);
    const r = score(v.input);
    assert.equal(r.score, v.expected.score, `${v.name} score`);
    assert.equal(r.band, v.expected.band, `${v.name} band`);
    assert.deepEqual(SUBSCORE_KEYS.map((k) => r.subscores[k]), v.expected.subscores, `${v.name} sub-scores`);
    assert.ok(Math.abs(r.breakdown.unroundedTotal - v.expected.unrounded) < 1e-9, `${v.name} unrounded`);
    if (v.expected.oracle) assert.deepEqual(r.oracleChecks.map((c) => c.status), v.expected.oracle, `${v.name} oracle checks`);
  }
});

test("priors: the pinned hash, aggregate sanity, and raw re-derivation when local dataset is present", () => {
  assert.equal(PRIORS_SHA256, PINNED_PRIORS_SHA256);
  const rawPath = path.join(__dirname, "../data/polymarket-closed.jsonl.gz");
  if (fs.existsSync(rawPath)) {
    const raw = zlib.gunzipSync(fs.readFileSync(rawPath));
    assert.deepEqual(computePriors(raw), priors, "data/priors-v2.json is not what the raw data produces");
    assert.equal(priors.provenance.rawSha256, sha256Hex(raw));
  }
  assert.ok(priors.polymarket.umaResolved > 50_000 && priors.polymarket.disputed > 0);
  const [lo, hi] = priors.polymarket.wilson95;
  assert.ok(lo < priors.polymarket.disputeRate && priors.polymarket.disputeRate < hi);
});

test("oracle checks flag stale, wide-confidence and wrong-feed reads, with exact boundaries", () => {
  const feed = "ef".repeat(32);
  const o = (p: Partial<OracleInputV2> = {}): OracleInputV2 => ({
    kind: "pyth", feedId: feed, observedFeedId: feed, windowSecs: 120, maxConfBps: 100, selection: "earliest-in-window", finalizeDelaySecs: 60,
    lastPublishTime: 1_000 - 10, lastPrice: "5500000000", lastConf: "2000000", expo: -8, ...p,
  });
  const st = (x: OracleInputV2) => Object.fromEntries(oracleChecks(x, 1_000).map((c) => [c.id, c.status]));
  assert.deepEqual(st(o()), { "feed-match": "pass", freshness: "pass", window: "pass", confidence: "pass", selection: "pass" });
  assert.equal(st(o({ lastPublishTime: 1_000 - ORACLE.freshOkSecs })).freshness, "pass");
  assert.equal(st(o({ lastPublishTime: 1_000 - ORACLE.freshOkSecs - 1 })).freshness, "warn");
  assert.equal(st(o({ lastPublishTime: 1_000 - ORACLE.freshFailSecs })).freshness, "warn");
  assert.equal(st(o({ lastPublishTime: 1_000 - ORACLE.freshFailSecs - 1 })).freshness, "fail"); // stale
  assert.equal(st(o({ lastConf: "27500000" })).confidence, "pass"); // 50 bps = exactly half the limit
  assert.equal(st(o({ lastConf: "27500001" })).confidence, "pass"); // 50.0000018 bps floors to 50
  assert.equal(st(o({ lastConf: "55000000" })).confidence, "warn"); // 100 bps = at the limit
  assert.equal(st(o({ lastConf: "55550000" })).confidence, "fail"); // 101 bps: wide confidence
  assert.equal(st(o({ observedFeedId: "00".repeat(32) }))["feed-match"], "fail"); // wrong feed
  assert.equal(st(o({ windowSecs: 59 })).window, "warn");
  assert.equal(st(o({ windowSecs: 60 })).window, "pass");
  assert.equal(st(o({ windowSecs: 120 })).window, "pass");
  assert.equal(st(o({ windowSecs: 121 })).window, "warn");
  assert.equal(st(o({ windowSecs: 601 })).window, "fail");
  assert.equal(st(o({ selection: "first-submitted" })).selection, "warn");
  // a zero price can never be a confident price
  assert.equal(st(o({ lastPrice: "0" })).confidence, "fail");
});

test("unavailable sub-scores are excluded and the weights renormalized over those that remain", () => {
  const rules = "This market resolves Yes if the Federal Reserve raises the target range at its December 9, 2026 meeting, as stated in the FOMC statement. Otherwise it resolves No.";
  const base = { subject: "jup:X", title: "t", rules, status: "open", closeTime: 1, resolveAt: null, observedAt: 2 };
  const poly = score({ ...base, venue: "polymarket" });
  const other = score({ ...base, venue: "other-venue" });
  assert.deepEqual([poly.coverage.available, other.coverage.available], [5, 3]);
  assert.equal(other.subscores.disputeHistory, null);
  assert.equal(other.subscores.settlementDelay, null);
  assert.match(other.unavailable.disputeHistory!, /no sourced dispute data/);
  // the market-specific sub-scores are identical across venues
  for (const k of ["wording", "sources", "oracle"] as const) assert.equal(poly.subscores[k], other.subscores[k]);
  const mean = (r: typeof other) => { const v = SUBSCORE_KEYS.map((k) => r.subscores[k]).filter((x): x is number => x !== null); return v.reduce((a, b) => a + b, 0) / v.length; };
  assert.ok(Math.abs(other.breakdown.unroundedTotal - mean(other)) < 1e-9);
  assert.ok(Math.abs(poly.breakdown.unroundedTotal - mean(poly)) < 1e-9);
  // venue-level + market-specific = total, and an unmeasured venue has no venue-level part
  for (const r of [poly, other]) assert.ok(Math.abs(r.breakdown.venueLevel.points + r.breakdown.marketSpecific.points - r.breakdown.unroundedTotal) < 1e-9);
  assert.equal(other.breakdown.venueLevel.points, 0);
  assert.ok(poly.breakdown.venueLevel.points > 0);
  assert.equal(venueFigures("polymarket").dispute!.base, (priors.polymarket.disputeRate / 0.05) * 100);
});

test("sub-scores round-trip through the on-chain encoding (null <-> 65535)", () => {
  const r = score({ subject: "jup:X", venue: "other-venue", title: "t", rules: "Resolves Yes if X happens by December 31, 2026. Otherwise No. The source is https://www.example.gov/data.", status: "open", closeTime: 1, resolveAt: null, observedAt: 2 });
  const chain = subscoresForChain(r);
  assert.equal(chain.filter((x) => x === NA_SUBSCORE).length, 2);
  assert.deepEqual(subscoresFromChain(chain), SUBSCORE_KEYS.map((k) => r.subscores[k]));
});

test("dates are recognised in common written forms; vague year-only phrases are not dates", () => {
  for (const t of ["by Dec 31, 2029", "on December 9, 2026", "2026-12-05T15:31:00Z", "before 31 December 2026", "by Sept. 9", "on 12/31/2026", "1st of March", "MAY 5"]) assert.ok(DATE_RE.test(t), t);
  for (const t of ["by the end of 2026", "sometime next year", "when the season ends", "in december"]) assert.ok(!DATE_RE.test(t), t);
});

test("hosts: URLs are parsed and de-duplicated, trailing punctuation dropped", () => {
  assert.deepEqual(hostsOf("see https://www.federalreserve.gov/a, and https://www.federalreserve.gov/b. Also http://data.chain.link/x)."), ["data.chain.link", "www.federalreserve.gov"]);
  assert.deepEqual(hostsOf("no urls here"), []);
});

test("scoring is deterministic: 100 runs, key order and JSON round-trips never change a byte", () => {
  const v = vectors.find((x) => x.name === "v04-polymarket-disputed-once")!;
  const first = JSON.stringify(score(v.input));
  const shuffled = Object.fromEntries(Object.entries(v.input).reverse()) as unknown as ScoreInput;
  for (let i = 0; i < 100; i++) assert.equal(JSON.stringify(score(i % 2 ? shuffled : JSON.parse(JSON.stringify(v.input)))), first);
  assert.equal(score(v.input).inputsHash, sha256Hex(canonicalJson(v.input)));
});

test("live runs can differ: changed inputs give a different inputs hash, never a silent score change", () => {
  const v = vectors.find((x) => x.name === "v01-polymarket-clean")!;
  const a = score(v.input);
  const later = score({ ...v.input, observedAt: v.input.observedAt + 60 });
  assert.notEqual(later.inputsHash, a.inputsHash);
  const vaguer = score({ ...v.input, rules: v.input.rules.replace("as stated in the FOMC statement", "as shown by a consensus of credible reporting") });
  assert.notEqual(vaguer.inputsHash, a.inputsHash);
  assert.ok(vaguer.score > a.score, "vaguer rules must not score as safer");
});

test("missing data: scoring refuses instead of producing a confident-looking number", () => {
  const base: ScoreInput = { subject: "jup:X", venue: "polymarket", title: "t", rules: "Resolves Yes if X happens by December 31, 2026 per https://example.gov.", status: "open", closeTime: 1, resolveAt: null, observedAt: 2 };
  const cases: [Partial<ScoreInput>, string][] = [[{ rules: "" }, "rules text"], [{ rules: "  \n " }, "rules text"], [{ closeTime: null }, "close time"], [{ venue: "" }, "venue"], [{ observedAt: Number.NaN }, "observation time"], [{ subject: " " }, "subject"]];
  for (const [patch, field] of cases) assert.throws(() => score({ ...base, ...patch }), (e: unknown) => e instanceof MissingDataError && e.missing.includes(field), field);
  const bad = { kind: "pyth" as const, feedId: "zz", observedFeedId: "", windowSecs: 120, maxConfBps: 100, selection: "whenever" as never, finalizeDelaySecs: 60, lastPublishTime: 1, lastPrice: "x", lastConf: "1", expo: -8 };
  assert.throws(() => score({ ...base, oracle: bad }), (e: unknown) => e instanceof MissingDataError && ["oracle feed id", "observed oracle feed id", "oracle price/confidence", "oracle selection rule"].every((m) => e.missing.includes(m)));
});

test("the dispatcher refuses unknown method versions and keeps v1 and v2 apart", () => {
  const v = vectors.find((x) => x.name === "v01-polymarket-clean")!;
  assert.throws(() => scoreWith(3, v.input), /unknown scoring method version 3/);
  assert.equal(scoreWith(1, v.input).methodVersion, 1);
  assert.equal(scoreWith(2, v.input).methodVersion, 2);
  assert.notEqual(scoreWith(1, v.input).score, scoreWith(2, v.input).score);
});
