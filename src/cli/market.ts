/**
 * npm run market -- create [--strike 54.50] [--minutes 10] [--window 300] [--conf-bps 100] [--deposit 50] [--price-bps 5000]
 * npm run market -- resolve MARKET_ID [--no-wait]
 * npm run market -- void MARKET_ID [--withdraw-only]
 */
import { PublicKey } from "@solana/web3.js";
import { createMarket, fetchEvidence, fetchRecord, finalizeMarket, pmMarketState, provider, recordPda, resolveMarket, returnVoidedLiquidity, submitEvidence, voidMarket } from "../chain";
import { RT_PROGRAM_ID, explorerAccount, explorerTx } from "../config";
import { PYTH_FEEDS, feedById, feedByName } from "../constants";
import { readPythAccount, formatPrice } from "../pyth";
import { DEFAULT_WINDOW_SECS, FINALIZE_DELAY_SECS, VOID_DELAY_SECS, evaluateRule, marketName, rulesText, sourcesDoc, strikeString, type PriceRuleParams } from "../rules";
import { checkSettlement, checkVoid, sideName } from "../settle";
import { appendLog, loadMarketDoc, saveMarketDoc } from "../store";
import { parseArgs, run } from "./args";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => Math.floor(Date.now() / 1000);
const num = (v: string | true | undefined, d: number) => (v === undefined || v === true ? d : Number(v));

async function create(flags: Record<string, string | true>) {
  const p = provider();
  const assetName = flags.asset && flags.asset !== true ? String(flags.asset) : "SOL/USD";
  const feed = feedByName(assetName);
  if (!feed) throw new Error(`unknown asset ${assetName}; supported: ${PYTH_FEEDS.map((f) => f.name).join(", ")}`);
  const px = await readPythAccount(p.connection, feed.pushAccount);
  const scale = 10 ** -feed.strikeExpo;
  const strikeVal =
    flags.strike !== undefined && flags.strike !== true
      ? BigInt(Math.round(Number(flags.strike) * scale))
      : BigInt(Math.round(Number(px.price) * 10 ** (px.expo - feed.strikeExpo)));
  const minutes = num(flags.minutes, 10);
  if (minutes < 5) throw new Error("pm-AMM markets must last at least 300 s: use --minutes 5 or more");
  const rule: PriceRuleParams = {
    feedId: feed.id,
    feedName: feed.name,
    strike: strikeVal,
    strikeExpo: feed.strikeExpo,
    // +60 s so rounding up to the minute never lands under pm-AMM's 300 s minimum at execution time.
    endTs: Math.ceil((now() + minutes * 60 + 60) / 60) * 60,
    windowSecs: num(flags.window, feed.defaultWindowSecs ?? DEFAULT_WINDOW_SECS),
    maxConfBps: num(flags["conf-bps"], 100),
  };
  const initialPriceBps = num(flags["price-bps"], 5000);
  const depositUsdc = num(flags.deposit, 50);

  console.log(`spot       ${feed.name} ${formatPrice(px.price, px.expo)} (Pyth, published ${now() - px.publishTime}s ago)`);
  console.log(`creating   ${marketName(rule)}`);
  const c = await createMarket(p, rule, initialPriceBps, depositUsdc);
  const doc = {
    pmMarket: c.pmMarket.toBase58(),
    record: c.record.toBase58(),
    marketId: c.marketId.toString(),
    name: marketName(rule),
    rule: { ...rule, strike: rule.strike.toString() },
    rulesVersion: 2 as const,
    rulesText: rulesText(rule, 2),
    sources: sourcesDoc(rule, 2),
    rulesHash: c.rulesHash,
    sourcesHash: c.sourcesHash,
    initialPriceBps,
    depositUsdc,
    txs: { create: c.createSig, ...(c.depositSig ? { deposit: c.depositSig } : {}) },
  };
  const file = saveMarketDoc(doc);
  appendLog("markets.jsonl", { event: "create", at: now(), pmMarket: doc.pmMarket, tx: c.createSig });

  const rec = await fetchRecord(p, c.pmMarket);
  const state = await pmMarketState(p, c.pmMarket);
  console.log(`market     ${doc.pmMarket}  ${explorerAccount(doc.pmMarket)}`);
  console.log(`record     ${doc.record}`);
  console.log(`rules hash   ${doc.rulesHash}  (on-chain: ${Buffer.from(rec!.rulesHash).toString("hex")})`);
  console.log(`sources hash ${doc.sourcesHash}  (on-chain: ${Buffer.from(rec!.sourcesHash).toString("hex")})`);
  console.log(`committed  slot ${rec!.committedSlot.toString()}, ${rule.endTs - Number(rec!.committedTs.toString())}s before the event`);
  console.log(`pm-AMM     authority ${state.authority.toBase58()} (Resolution Trust PDA), YES price ${state.yesPrice?.toFixed(4)}`);
  console.log(`ends       ${new Date(rule.endTs * 1000).toISOString()}, settlement window ${rule.windowSecs}s, earliest in-window update wins, finalizable ${rule.windowSecs + FINALIZE_DELAY_SECS}s after the event`);
  console.log(`rules doc  ${file}`);
  console.log(`create tx  ${explorerTx(c.createSig)}`);
  if (c.depositSig) console.log(`deposit tx ${explorerTx(c.depositSig)}  (${depositUsdc} mUSDC liquidity)`);
}

async function resolve(id: string, flags: Record<string, string | true>) {
  const p = provider();
  const pmMarket = new PublicKey(id);
  const rec = await fetchRecord(p, pmMarket);
  if (!rec) throw new Error(`no Resolution Trust record for ${id}`);
  const rule = {
    feedId: Buffer.from(rec.feedId).toString("hex"),
    strike: BigInt(rec.strike.toString()),
    strikeExpo: rec.strikeExpo,
    endTs: Number(rec.endTs.toString()),
    windowSecs: rec.windowSecs,
    maxConfBps: rec.maxConfBps,
  };
  const feed = feedById(rule.feedId);
  console.log(`market     ${id}`);
  console.log(`rule       YES iff ${feed?.name ?? "feed"} > $${strikeString(rule.strike, rule.strikeExpo)} in [${new Date(rule.endTs * 1000).toISOString()}, +${rule.windowSecs}s]`);

  let sig: string | null = null;
  const evidence0 = await fetchEvidence(p, pmMarket);
  const evidenceFlow = evidence0 !== null;
  console.log(`selection  ${evidenceFlow ? "earliest in-window update wins (submit_evidence, then finalize)" : "legacy market: the first valid in-window update submitted wins (resolve)"}`);
  if (rec.outcome === 0) {
    if (now() < rule.endTs) {
      if (flags["no-wait"]) throw new Error(`market ends in ${rule.endTs - now()}s`);
      console.log(`waiting    ${rule.endTs - now()}s until the event time`);
      while (now() < rule.endTs) await sleep(1000);
    }
    if (!feed) throw new Error(`no push account configured for feed ${rule.feedId}`);
    if (!evidenceFlow) {
      // Legacy: poll the push feed until an update inside the committed window lands on-chain.
      for (;;) {
        const px = await readPythAccount(p.connection, feed.pushAccount);
        const verdict = evaluateRule(rule, px);
        if (verdict.ok) {
          console.log(`evidence   Pyth ${feed.name} ${formatPrice(px.price, px.expo)} ± ${formatPrice(px.conf, px.expo)} published ${new Date(px.publishTime * 1000).toISOString()}`);
          sig = await resolveMarket(p, pmMarket, feed.pushAccount);
          break;
        }
        if (verdict.reason === "after window") throw new Error("the feed's latest update is after the settlement window; see LIMITS.md");
        await sleep(2000);
      }
    } else {
      // Evidence flow: watch the push feed through the whole window and submit every valid update that is
      // earlier than the recorded one. The earliest wins whoever submits it, so a settler cannot pick a price.
      const windowEnd = rule.endTs + rule.windowSecs;
      let best = evidence0!.bestPublishTime.toNumber();
      let lastSeen = 0;
      console.log(`watching   the Pyth ${feed.name} push feed until ${new Date(windowEnd * 1000).toISOString()} (window end)`);
      while (now() <= windowEnd + 5) {
        const px = await readPythAccount(p.connection, feed.pushAccount);
        if (px.publishTime !== lastSeen) {
          lastSeen = px.publishTime;
          const verdict = evaluateRule(rule, px);
          const at = new Date(px.publishTime * 1000).toISOString();
          if (!verdict.ok) console.log(`seen       ${at} price ${formatPrice(px.price, px.expo)}: not valid evidence (${verdict.reason})`);
          else if (best !== 0 && px.publishTime >= best) console.log(`seen       ${at} price ${formatPrice(px.price, px.expo)}: not earlier than the recorded ${new Date(best * 1000).toISOString()}, not submitted`);
          else {
            try {
              const t = await submitEvidence(p, pmMarket, feed.pushAccount);
              best = px.publishTime;
              console.log(`submitted  ${at} price ${formatPrice(px.price, px.expo)} ± ${formatPrice(px.conf, px.expo)} → ${verdict.yes ? "YES" : "NO"} candidate: ${explorerTx(t)}`);
              appendLog("markets.jsonl", { event: "submit_evidence", at: now(), pmMarket: id, tx: t, publishTime: px.publishTime });
            } catch (e) {
              console.log(`seen       ${at}: submission refused (${e instanceof Error ? e.message.split("\n")[0] : e})`);
            }
          }
        }
        await sleep(2000);
      }
      const ev = await fetchEvidence(p, pmMarket);
      if (!ev || ev.bestPublishTime.toNumber() === 0) throw new Error("no valid update was published in the window: the market cannot be finalized (see LIMITS.md)");
      const finalizeAt = rule.endTs + rule.windowSecs + FINALIZE_DELAY_SECS;
      if (now() < finalizeAt) console.log(`waiting    ${finalizeAt - now()}s until finalization opens (${FINALIZE_DELAY_SECS}s after the window, so earlier updates can still be submitted)`);
      while (now() < finalizeAt + 2) await sleep(1000);
      sig = await finalizeMarket(p, pmMarket);
    }
  } else {
    console.log("already resolved on-chain; checking it");
  }

  const after = (await fetchRecord(p, pmMarket))!;
  const pm = await pmMarketState(p, pmMarket);
  if (after.outcome === 3) {
    const ev = await fetchEvidence(p, pmMarket);
    const chk = checkVoid({ recordOutcome: after.outcome, pmResolved: pm.resolved, pmWinningSide: pm.winningSide, bestPublishTime: ev ? ev.bestPublishTime.toNumber() : 0 });
    console.log(`voided by  ${after.settler.toBase58()} at slot ${after.settleSlot.toString()}`);
    console.log(`outcome    record VOID, pm-AMM ${pm.resolved ? sideName(pm.winningSide) : "UNRESOLVED (no YES/NO payout)"}`);
    console.log(chk.match ? "MATCH      market was voided with no evidence and pm-AMM stayed unresolved" : `MISMATCH   ${chk.problems.join("; ")}`);
    if (!chk.match) process.exitCode = 2;
    return;
  }
  const recomputed = evaluateRule(rule, {
    feedId: rule.feedId,
    price: BigInt(after.settlePrice.toString()),
    conf: BigInt(after.settleConf.toString()),
    expo: after.settleExpo,
    publishTime: Number(after.settlePublishTime.toString()),
  });
  const chk = checkSettlement({ recordOutcome: after.outcome, pmResolved: pm.resolved, pmWinningSide: pm.winningSide, recomputed });
  console.log(`settled by ${after.settler.toBase58()} with price ${formatPrice(BigInt(after.settlePrice.toString()), after.settleExpo)} published ${new Date(Number(after.settlePublishTime.toString()) * 1000).toISOString()}`);
  console.log(`outcome    record ${sideName(after.outcome)}, pm-AMM ${sideName(pm.winningSide)}, recomputed from committed rule ${sideName(chk.expected)}`);
  const match = chk.match;
  console.log(match ? "MATCH      outcome computed from the committed rule matches settlement" : `MISMATCH   ${chk.problems.join("; ")}`);
  if (!sig && after.outcome !== 0) {
    // Already settled: find the settlement transaction on-chain rather than trusting a local file.
    const sigs = await p.connection.getSignaturesForAddress(recordPda(pmMarket), { limit: 50 }, "confirmed");
    for (const s of sigs) {
      if (s.err) continue;
      const t = await p.connection.getTransaction(s.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
      const logs = t?.meta?.logMessages ?? [];
      const i = logs.findIndex((l) => l === `Program ${RT_PROGRAM_ID.toBase58()} invoke [1]`);
      if (i >= 0 && (logs[i + 1] === "Program log: Instruction: Resolve" || logs[i + 1] === "Program log: Instruction: Finalize")) {
        console.log(`resolve tx ${explorerTx(s.signature)}  (found on-chain, slot ${s.slot})`);
        break;
      }
    }
  }
  if (sig) {
    console.log(`resolve tx ${explorerTx(sig)}`);
    try {
      const doc = loadMarketDoc(id);
      doc.txs.resolve = sig;
      saveMarketDoc(doc);
    } catch { /* market created elsewhere */ }
    appendLog("markets.jsonl", { event: "resolve", at: now(), pmMarket: id, tx: sig, outcome: sideName(after.outcome), match });
  }
  if (!match) process.exitCode = 2;
}

async function voidCmd(id: string, flags: Record<string, string | true>) {
  const p = provider();
  const pmMarket = new PublicKey(id);
  const rec = await fetchRecord(p, pmMarket);
  if (!rec) throw new Error(`no Resolution Trust record for ${id}`);
  const voidAt = Number(rec.endTs.toString()) + rec.windowSecs + VOID_DELAY_SECS;
  console.log(`market     ${id}`);
  let voidSig: string | null = null;
  if (rec.outcome === 0 && !flags["withdraw-only"]) {
    if (now() < voidAt) throw new Error(`too early to void: voiding opens in ${voidAt - now()}s (${new Date(voidAt * 1000).toISOString()})`);
    voidSig = await voidMarket(p, pmMarket);
    console.log(`void tx    ${explorerTx(voidSig)}`);
    appendLog("markets.jsonl", { event: "void", at: now(), pmMarket: id, tx: voidSig });
  } else if (rec.outcome === 3) {
    console.log(`status     already voided on-chain (slot ${rec.settleSlot.toString()})`);
  } else if (rec.outcome !== 0) {
    throw new Error(`market is already settled as ${sideName(rec.outcome)}, cannot void`);
  }
  const ret = await returnVoidedLiquidity(p, pmMarket);
  if (ret.claimSig) console.log(`claim tx   ${explorerTx(ret.claimSig)}`);
  if (ret.redeemSig) console.log(`redeem tx  ${explorerTx(ret.redeemSig)}`);
  console.log(`returned   ${ret.returnedUsdc.toFixed(6)} mUSDC (remaining YES ${ret.remainingYes.toFixed(6)}, NO ${ret.remainingNo.toFixed(6)})`);
}

run(async () => {
  const { pos, flags } = parseArgs();
  const [cmd, id] = pos;
  if (cmd === "create") return create(flags);
  if (cmd === "resolve" && id) return resolve(id, flags);
  if (cmd === "void" && id) return voidCmd(id, flags);
  throw new Error("usage: npm run market -- create [...] | resolve MARKET_ID | void MARKET_ID");
});
