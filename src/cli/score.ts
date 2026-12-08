/**
 * npm run score -- MARKET_ID [--no-anchor] [--method 1|2] [--json]
 * MARKET_ID: a Jupiter Prediction Polymarket market id (e.g. POLY-3215008) or a
 * pm-AMM market address created through Resolution Trust.
 * Without a wallet the score is printed but not anchored.
 */
import { anchorScore, hasWallet, provider, scorePda } from "../chain";
import { WALLET_PATH, explorerTx } from "../config";
import { inputFor } from "../inputs";
import { LATEST_VERSION, SUBSCORE_KEYS, anchorSubject, scoreWith, subscoreValues } from "../scorer";
import type { ScoreResultV2 } from "../scoring/v2";
import { saveSnapshot } from "../store";
import { parseArgs, run } from "./args";

run(async () => {
  const { pos, flags } = parseArgs();
  const id = pos[0];
  if (!id) throw new Error("usage: npm run score -- MARKET_ID [--no-anchor] [--method 1|2]");
  const version = flags.method === undefined || flags.method === true ? LATEST_VERSION : Number(flags.method);
  const p = provider();
  const input = await inputFor(p, id);
  const result = scoreWith(version, input);
  const snap: Parameters<typeof saveSnapshot>[0] = { input, result };
  if (!flags["no-anchor"] && hasWallet()) {
    const tx = await anchorScore(p, result);
    snap.anchor = { tx, account: scorePda(p.wallet.publicKey, anchorSubject(input.subject, result.methodVersion)).toBase58(), anchorer: p.wallet.publicKey.toBase58(), cluster: "devnet" };
  }
  const file = saveSnapshot(snap);
  if (flags.json) return void console.log(JSON.stringify(snap, null, 2));

  const vals = subscoreValues(result);
  console.log(`market     ${input.subject}  (${input.venue}, ${input.status})`);
  console.log(`title      ${input.title}`);
  console.log(`risk score ${result.score}/100  (${result.band})   method v${result.methodVersion}`);
  SUBSCORE_KEYS.forEach((k, i) => {
    const v = vals[i];
    const why = result.methodVersion === 2 ? (result as ScoreResultV2).unavailable[k] : undefined;
    console.log(`  ${k.padEnd(16)} ${v === null ? " n/a" : String(v).padStart(3)}${why ? `   excluded: ${why}` : ""}`);
  });

  if (result.methodVersion === 2) {
    const r = result as ScoreResultV2;
    const b = r.breakdown;
    const f1 = (x: number) => (x >= 0 ? "+" : "") + x.toFixed(1);
    console.log(`coverage        ${r.coverage.available} of ${r.coverage.of} sub-scores have data; weights renormalized over those ${r.coverage.available}`);
    console.log(`venue-level     ${f1(b.venueLevel.points).padStart(6)} pts  ${b.venue}${b.venueLevel.sources.length ? ": " + b.venueLevel.sources.join("; ") : ": none (no sourced venue figures)"}`);
    console.log(`market-specific ${f1(b.marketSpecific.points).padStart(6)} pts  from this market's rules, data and oracle checks`);
    console.log(`                = ${b.unroundedTotal.toFixed(1)} → ${r.score}/100`);
    if (r.oracleChecks.length) {
      console.log("oracle checks:");
      for (const c of r.oracleChecks) console.log(`  ${c.status.toUpperCase().padEnd(4)} ${c.id.padEnd(10)} ${c.points ? "+" + c.points : " 0"}  ${c.detail}`);
    }
  } else {
    const b = (result as unknown as { breakdown?: { venuePrior: { points: number }; venueLabel: string; venue: string; marketSpecific: { points: number } } }).breakdown;
    if (b) {
      console.log(`venue prior     ${b.venuePrior.points.toFixed(1).padStart(6)} pts  ${b.venue} (${b.venueLabel}) [v1 UNSOURCED PRIOR]`);
      console.log(`market-specific ${b.marketSpecific.points.toFixed(1).padStart(6)} pts`);
    }
  }

  console.log("why:");
  for (const f of result.findings) console.log(`  [${f.subscore}] ${f.points >= 0 ? "+" : ""}${Math.round(f.points)} ${f.why}`);
  const t = (s: number | null) => (s === null ? "none" : new Date(s * 1000).toISOString());
  console.log("input data used:");
  console.log(`  venue      ${input.venue}`);
  console.log(`  status     ${input.status}`);
  console.log(`  closes     ${t(input.closeTime)}   resolves ${t(input.resolveAt)}`);
  if (input.umaStatuses !== undefined) console.log(`  UMA status history  ${input.umaStatuses === null ? "lookup failed or market not found" : JSON.stringify(input.umaStatuses)}`);
  if (input.oracle) {
    const o = input.oracle;
    console.log(`  oracle     Pyth feed 0x${o.feedId}, window ${o.windowSecs}s, max confidence ${o.maxConfBps} bps, selection ${o.selection}`);
    console.log(`  feed state price ${o.lastPrice} conf ${o.lastConf} expo ${o.expo}, published ${t(o.lastPublishTime)} (read account carries feed 0x${o.observedFeedId.slice(0, 8)}…)`);
  }
  console.log(`  observed   ${t(input.observedAt)}`);
  console.log(`  rules      (${input.rules.length} chars)`);
  for (const line of input.rules.split("\n").filter(Boolean)) console.log(`    | ${line}`);
  console.log(`inputs     sha256 ${result.inputsHash} (canonical JSON of the input data above)`);
  if (result.methodVersion === 2) console.log(`priors     sha256 ${(result as ScoreResultV2).priorsSha256} (data/priors-v2.json, part of method v2)`);
  console.log(`saved      ${file}`);
  if (snap.anchor) console.log(`anchored   ${explorerTx(snap.anchor.tx)}`);
  else console.log(`not anchored (${flags["no-anchor"] ? "--no-anchor" : `no wallet at ${WALLET_PATH}; set RT_WALLET to anchor`})`);
});
