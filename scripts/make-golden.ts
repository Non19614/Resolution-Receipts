/**
 * Writes test/golden/*.json. Two kinds of vector:
 *  - "derived": synthetic inputs whose expected sub-scores, total and band were worked out BY HAND from the
 *    rules in docs/method.md and are written below as constants. This script refuses to write a vector if
 *    the scorer disagrees, so a bug in the scorer cannot silently become the expected value.
 *  - "recorded": inputs captured from live APIs on 5 Dec 2026; the expected output is what the scorer
 *    produced and was reviewed, not independently derived (said so in each file).
 *
 *   npx tsx scripts/make-golden.ts [--recorded]    (--recorded fetches live markets; derived vectors need no network)
 */
import fs from "node:fs";
import path from "node:path";
import { rulesText, type PriceRuleParams } from "../src/rules";
import { score, type ScoreInput } from "../src/scorer";
import { SOL_USD_FEED_ID } from "../src/config";
import { PRIORS_SHA256 } from "../src/scoring/v2";
import { jupiterInput } from "../src/inputs";

const DIR = path.resolve(__dirname, "../test/golden");
const OBS = 1_796_487_500;

interface Expected { score: number; band: "low" | "medium" | "high"; subscores: (number | null)[]; unrounded: number; oracle?: string[] }
interface Vector { name: string; kind: "derived" | "recorded"; note: string; input: ScoreInput; expected: Expected }

const R0 = "This market resolves Yes if the Federal Reserve raises the target range at its December 9, 2026 meeting, as stated in the FOMC statement at https://www.federalreserve.gov/monetarypolicy/openmarket.htm. Otherwise it resolves No.";
const R_VAGUE = "Resolves Yes if a consensus of credible reporting shows it happened.";
const R_CHAINLINK = "This market resolves Up if the SOL/USD price at 4:15 PM ET on December 5, 2026 is higher than the price at 4:00 PM ET on the same day. The resolution source is https://data.chain.link/streams/sol-usd-twap-60s-streams. If no data is available the market resolves 50-50.";

const base = (subject: string, venue: string, rules: string, extra: Partial<ScoreInput> = {}): ScoreInput => ({
  subject, venue, title: subject, rules, status: "open", closeTime: 1_798_000_000, resolveAt: null, observedAt: OBS, ...extra,
});

const RULE: PriceRuleParams = { feedId: SOL_USD_FEED_ID, feedName: "SOL/USD", strike: 5500n, strikeExpo: -2, endTs: 1_796_488_800, windowSecs: 120, maxConfBps: 100 };
const rt = (name: string, o: { age?: number; conf?: string; window?: number; observedFeed?: string; selection?: "earliest-in-window" | "first-submitted"; finalize?: number }): ScoreInput => {
  const window = o.window ?? 120;
  const rule = { ...RULE, windowSecs: window };
  return base(`rt:${name}`, "resolution-trust", rulesText(rule, 2), {
    closeTime: rule.endTs,
    resolveAt: rule.endTs + window,
    oracle: {
      kind: "pyth", feedId: SOL_USD_FEED_ID, observedFeedId: o.observedFeed ?? SOL_USD_FEED_ID, windowSecs: window, maxConfBps: 100,
      selection: o.selection ?? "earliest-in-window", finalizeDelaySecs: o.finalize ?? 60,
      lastPublishTime: OBS - (o.age ?? 10), lastPrice: "5500000000", lastConf: o.conf ?? "2000000", expo: -8,
    },
  });
};

const POLY_UMA = (s: string[]) => ({ umaStatuses: s });
const derived: { name: string; note: string; input: ScoreInput; expected: Expected }[] = [
  { name: "v01-polymarket-clean", note: "wording 10-8(fallback 'otherwise')=2; sources 35-5(.gov)=30; oracle 50; dispute round(0.00783/0.05*100=15.66)=16; delay round(31.650556/168*100=18.84)=19; (2+30+50+16+19)/5=23.4", input: base("jup:V01", "polymarket", R0), expected: { score: 23, band: "low", subscores: [2, 30, 50, 16, 19], unrounded: 23.4 } },
  { name: "v02-kalshi-same-text", note: "same text on Kalshi: dispute and delay are n/a, three sub-scores renormalized: (2+30+50)/3=27.333", input: base("jup:V02", "kalshi", R0), expected: { score: 27, band: "low", subscores: [2, 30, 50, null, null], unrounded: 82 / 3 } },
  { name: "v03-unknown-venue", note: "an unknown venue has no figures either: 27.333", input: base("jup:V03", "somewhere-else", R0), expected: { score: 27, band: "low", subscores: [2, 30, 50, null, null], unrounded: 82 / 3 } },
  { name: "v04-polymarket-disputed-once", note: "market itself disputed once: dispute 80; (2+30+50+80+19)/5=36.2", input: base("jup:V04", "polymarket", R0, POLY_UMA(["proposed", "disputed"])), expected: { score: 36, band: "medium", subscores: [2, 30, 50, 80, 19], unrounded: 36.2 } },
  { name: "v05-polymarket-disputed-three-times", note: "three disputes: 80+5*2=90; (2+30+50+90+19)/5=38.2", input: base("jup:V05", "polymarket", R0, POLY_UMA(["proposed", "disputed", "proposed", "disputed", "proposed", "disputed"])), expected: { score: 38, band: "medium", subscores: [2, 30, 50, 90, 19], unrounded: 38.2 } },
  { name: "v06-polymarket-proposed-only", note: "proposed but never disputed: venue base only, same as v01", input: base("jup:V06", "polymarket", R0, POLY_UMA(["proposed"])), expected: { score: 23, band: "low", subscores: [2, 30, 50, 16, 19], unrounded: 23.4 } },
  { name: "v07-vague-and-short-kalshi", note: "wording 10+25+15+20(no date)+20(short)=90; sources 70+20(crowd)=90; oracle 50; (90+90+50)/3=76.667", input: base("jup:V07", "kalshi", R_VAGUE), expected: { score: 77, band: "high", subscores: [90, 90, 50, null, null], unrounded: 230 / 3 } },
  { name: "v08-chainlink-polymarket", note: "wording 10-8(50-50)=2; sources 35-10(resolution source)-15(chain.link)=10; oracle 50-20(machine host)-15(4:15 PM ET)=15; dispute 16; delay 19; 62/5=12.4", input: base("jup:V08", "polymarket", R_CHAINLINK), expected: { score: 12, band: "low", subscores: [2, 10, 15, 16, 19], unrounded: 12.4 } },
  { name: "o01-healthy", note: "wording 0; sources 5; oracle 0 (all five checks pass); delay (120+60)/3600*100=5; dispute n/a; (0+5+0+5)/4=2.5", input: rt("O01", {}), expected: { score: 3, band: "low", subscores: [0, 5, 0, null, 5], unrounded: 2.5, oracle: ["pass", "pass", "pass", "pass", "pass"] } },
  { name: "o02-stale-fail", note: "age 200s > 180s: freshness fail +35; (0+5+35+5)/4=11.25", input: rt("O02", { age: 200 }), expected: { score: 11, band: "low", subscores: [0, 5, 35, null, 5], unrounded: 11.25, oracle: ["pass", "fail", "pass", "pass", "pass"] } },
  { name: "o03-stale-warn", note: "age 90s in (60,180]: freshness warn +15; (0+5+15+5)/4=6.25", input: rt("O03", { age: 90 }), expected: { score: 6, band: "low", subscores: [0, 5, 15, null, 5], unrounded: 6.25, oracle: ["pass", "warn", "pass", "pass", "pass"] } },
  { name: "o04-confidence-fail", note: "conf 150 bps vs 100 limit: fail +35; (0+5+35+5)/4=11.25", input: rt("O04", { conf: "82500000" }), expected: { score: 11, band: "low", subscores: [0, 5, 35, null, 5], unrounded: 11.25, oracle: ["pass", "pass", "pass", "fail", "pass"] } },
  { name: "o05-confidence-warn", note: "conf 60 bps = 0.6 of limit > 0.5: warn +15; 6.25", input: rt("O05", { conf: "33000000" }), expected: { score: 6, band: "low", subscores: [0, 5, 15, null, 5], unrounded: 6.25, oracle: ["pass", "pass", "pass", "warn", "pass"] } },
  { name: "o06-wrong-feed", note: "the account read carries another feed: feed-match fail +50; (0+5+50+5)/4=15", input: rt("O06", { observedFeed: "00".repeat(32) }), expected: { score: 15, band: "low", subscores: [0, 5, 50, null, 5], unrounded: 15, oracle: ["fail", "pass", "pass", "pass", "pass"] } },
  { name: "o07-legacy-first-submitted", note: "selection first-submitted: warn +20; delay 120/3600*100=3.33 -> 3; (0+5+20+3)/4=7", input: rt("O07", { selection: "first-submitted", finalize: 0 }), expected: { score: 7, band: "low", subscores: [0, 5, 20, null, 3], unrounded: 7, oracle: ["pass", "pass", "pass", "pass", "warn"] } },
  { name: "o08-window-too-short", note: "window 30s < 60s: warn +10; delay (30+60)/3600*100=2.5 -> 3; (0+5+10+3)/4=4.5", input: rt("O08", { window: 30 }), expected: { score: 5, band: "low", subscores: [0, 5, 10, null, 3], unrounded: 4.5, oracle: ["pass", "pass", "warn", "pass", "pass"] } },
  { name: "o09-window-too-long", note: "window 900s > 600s: fail +25; delay (900+60)/3600*100=26.67 -> 27; (0+5+25+27)/4=14.25", input: rt("O09", { window: 900 }), expected: { score: 14, band: "low", subscores: [0, 5, 25, null, 27], unrounded: 14.25, oracle: ["pass", "pass", "fail", "pass", "pass"] } },
  { name: "o10-everything-wrong", note: "35+50+35+25+20=165 capped at 100; delay 900/3600*100=25; (0+5+100+25)/4=32.5", input: rt("O10", { age: 200, observedFeed: "00".repeat(32), conf: "82500000", window: 900, selection: "first-submitted", finalize: 0 }), expected: { score: 33, band: "low", subscores: [0, 5, 100, null, 25], unrounded: 32.5, oracle: ["fail", "fail", "fail", "fail", "warn"] } },
  { name: "o11-confidence-at-limit", note: "conf exactly 100 bps: ratio 1 is not > 1, so warn +15 not fail; 6.25", input: rt("O11", { conf: "55000000" }), expected: { score: 6, band: "low", subscores: [0, 5, 15, null, 5], unrounded: 6.25, oracle: ["pass", "pass", "pass", "warn", "pass"] } },
  { name: "o12-age-at-fresh-limit", note: "age exactly 60s is still fresh: pass; 2.5", input: rt("O12", { age: 60 }), expected: { score: 3, band: "low", subscores: [0, 5, 0, null, 5], unrounded: 2.5, oracle: ["pass", "pass", "pass", "pass", "pass"] } },
  { name: "o13-age-just-past-fail-limit", note: "age 181s > 180s: fail +35; 11.25", input: rt("O13", { age: 181 }), expected: { score: 11, band: "low", subscores: [0, 5, 35, null, 5], unrounded: 11.25, oracle: ["pass", "fail", "pass", "pass", "pass"] } },
];

const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;
function write(v: Vector) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, `${v.name}.json`), JSON.stringify({ ...v, priorsSha256: PRIORS_SHA256 }, null, 2) + "\n");
}

async function main() {
  let bad = 0;
  for (const d of derived) {
    const r = score(d.input);
    const got = SUBSCORE_ORDER.map((k) => r.subscores[k]);
    const ok = r.score === d.expected.score && r.band === d.expected.band && close(r.breakdown.unroundedTotal, d.expected.unrounded) &&
      JSON.stringify(got) === JSON.stringify(d.expected.subscores) &&
      (!d.expected.oracle || JSON.stringify(r.oracleChecks.map((c) => c.status)) === JSON.stringify(d.expected.oracle));
    if (!ok) {
      bad++;
      console.error(`MISMATCH ${d.name}: hand-derived ${JSON.stringify(d.expected)} vs scorer ${JSON.stringify({ score: r.score, band: r.band, subscores: got, unrounded: r.breakdown.unroundedTotal, oracle: r.oracleChecks.map((c) => c.status) })}`);
      continue;
    }
    write({ name: d.name, kind: "derived", note: d.note, input: d.input, expected: d.expected });
  }
  if (bad) throw new Error(`${bad} derived vector(s) disagree with the scorer; nothing written for them. Fix the hand derivation or the scorer, not the expectation.`);
  console.log(`wrote ${derived.length} derived vectors`);

  if (process.argv.includes("--recorded")) {
    const ids = [["rec01-polymarket-fed-25bps", "POLY-3215008"], ["rec02-kalshi-openai-agi", "OAIAGI-29"], ["rec03-kalshi-venezuela-leader", "KXVENEZUELALEADER-26DEC31-NMAD"], ["rec04-kalshi-trump-pardons", "KXTRUMPPARDONS-29JAN21-ETRU"]];
    for (const [name, id] of ids) {
      const input = await jupiterInput(id);
      const r = score(input);
      write({
        name, kind: "recorded",
        note: `captured live from Jupiter Prediction (and Polymarket's API for the UMA history) on 5 Dec 2026; expected output is what the scorer produced and was reviewed, NOT independently derived`,
        input,
        expected: { score: r.score, band: r.band, subscores: SUBSCORE_ORDER.map((k) => r.subscores[k]), unrounded: r.breakdown.unroundedTotal },
      });
      console.log("recorded", name, r.score);
    }
  }
}
const SUBSCORE_ORDER = ["wording", "sources", "oracle", "disputeHistory", "settlementDelay"] as const;
main().catch((e) => { console.error(e.message); process.exit(1); });
