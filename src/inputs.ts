import { PublicKey } from "@solana/web3.js";
import type { AnchorProvider } from "@anchor-lang/core";
import { fetchJupMarket, fetchUmaStatuses } from "./jupiter";
import { fetchEvidence, fetchRecord } from "./chain";
import { readPythAccount } from "./pyth";
import { feedById } from "./config";
import { FINALIZE_DELAY_SECS, marketName, rulesText, type PriceRuleParams } from "./rules";
import { loadMarketDoc } from "./store";
import type { ScoreInput } from "./scorer";

export const nowSecs = () => Math.floor(Date.now() / 1000);

/** Inputs for a live Jupiter Prediction market (Polymarket-sourced; one external venue was excluded because its API terms restrict storing and sharing data). */
export async function jupiterInput(marketId: string): Promise<ScoreInput> {
  const m = await fetchJupMarket(marketId);
  if (m.provider !== "polymarket") {
    throw new Error(`unsupported external venue "${m.provider}": one external venue was excluded because its API terms restrict storing and sharing data`);
  }
  const umaStatuses = m.conditionId ? await fetchUmaStatuses(m.conditionId) : undefined;
  return {
    subject: `jup:${m.marketId}`,
    venue: m.provider,
    title: m.title,
    rules: [m.rulesPrimary, m.rulesSecondary].filter(Boolean).join("\n\n"),
    status: m.status,
    closeTime: m.closeTime ?? null,
    resolveAt: m.resolveAt ?? null,
    ...(umaStatuses !== undefined ? { umaStatuses } : {}),
    observedAt: nowSecs(),
  };
}

/** Inputs for a market created through Resolution Trust: committed record + rules doc + live feed state. */
export async function rtInput(p: AnchorProvider, pmMarket: PublicKey): Promise<ScoreInput> {
  const rec = await fetchRecord(p, pmMarket);
  if (!rec) throw new Error(`no Resolution Trust record for ${pmMarket.toBase58()}`);
  const feedId = Buffer.from(rec.feedId).toString("hex");
  const feed = feedById(feedId);
  if (!feed) throw new Error(`feed ${feedId} has no known push account`);
  const px = await readPythAccount(p.connection, feed.pushAccount);
  // New-style markets have an evidence account and settle "earliest wins" (+ a finalize delay); legacy ones "first submitted".
  const earliest = (await fetchEvidence(p, pmMarket)) !== null;
  let title: string;
  let rules: string;
  try {
    const doc = loadMarketDoc(pmMarket.toBase58());
    title = doc.name;
    rules = doc.rulesText;
  } catch {
    const rp: PriceRuleParams = {
      feedId,
      feedName: feed.name,
      strike: BigInt(rec.strike.toString()),
      strikeExpo: rec.strikeExpo,
      endTs: Number(rec.endTs.toString()),
      windowSecs: rec.windowSecs,
      maxConfBps: rec.maxConfBps,
    };
    title = marketName(rp);
    rules = rulesText(rp, earliest ? 2 : 1);
  }
  return {
    subject: `rt:${pmMarket.toBase58()}`,
    venue: "resolution-trust",
    title,
    rules,
    status: rec.outcome === 0 ? "open" : "resolved",
    closeTime: Number(rec.endTs.toString()),
    resolveAt: Number(rec.endTs.toString()) + rec.windowSecs,
    oracle: {
      kind: "pyth",
      feedId,
      observedFeedId: px.feedId,
      selection: earliest ? "earliest-in-window" : "first-submitted",
      finalizeDelaySecs: earliest ? FINALIZE_DELAY_SECS : 0,
      windowSecs: rec.windowSecs,
      maxConfBps: rec.maxConfBps,
      lastPublishTime: px.publishTime,
      lastPrice: px.price.toString(),
      lastConf: px.conf.toString(),
      expo: px.expo,
    },
    observedAt: nowSecs(),
  };
}

export async function inputFor(p: AnchorProvider | null, id: string): Promise<ScoreInput> {
  const asKey = (() => { try { return new PublicKey(id); } catch { return null; } })();
  if (asKey && id.length >= 32) {
    if (!p) throw new Error("a provider is needed for on-chain markets");
    return rtInput(p, asKey);
  }
  return jupiterInput(id);
}
