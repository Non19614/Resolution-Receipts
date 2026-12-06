/**
 * Canonical rules and sources documents for markets created through
 * Resolution Trust. Their sha256 hashes are committed on-chain before the
 * event; anyone holding these documents can recompute the hashes.
 */
import { canonicalJson, sha256 } from "./hash";
import { PM_AMM_ID, PYTH_RECEIVER_ID, RT_PROGRAM_ID, SOL_USD_FEED_ID, SOL_USD_PUSH } from "./constants";

export interface PriceRuleParams {
  feedId: string; // hex, 32 bytes
  feedName: string;
  strike: bigint; // integer, scaled by 10^strikeExpo
  strikeExpo: number;
  endTs: number;
  windowSecs: number;
  maxConfBps: number;
}

/**
 * Rules text versions. v1 (markets created before M2, settled by the legacy `resolve`: the first
 * valid in-window update submitted wins) is FROZEN so those markets' committed hashes stay checkable.
 * v2 (markets created from M2 on, settled by `submit_evidence` + `finalize`: the earliest in-window
 * update wins) is what `rulesText` produces by default.
 */
export type RulesVersion = 1 | 2;
export const RULES_VERSION: RulesVersion = 2;
export const FINALIZE_DELAY_SECS = 60;
export const VOID_DELAY_SECS = FINALIZE_DELAY_SECS;
/** Default settlement window for newly created markets (5 min covers ~7-8 devnet Pyth pushes). */
export const DEFAULT_WINDOW_SECS = 300;

const iso = (t: number) => new Date(t * 1000).toISOString().replace(".000Z", "Z");

export function strikeString(strike: bigint, expo: number): string {
  if (expo >= 0) return (strike * 10n ** BigInt(expo)).toString();
  const s = strike.toString().padStart(-expo + 1, "0");
  return `${s.slice(0, s.length + expo)}.${s.slice(s.length + expo)}`;
}

export function marketName(p: PriceRuleParams): string {
  // pm-AMM names are 1..64 bytes.
  return `${p.feedName} > $${strikeString(p.strike, p.strikeExpo)} at ${iso(p.endTs).slice(0, 16)}Z`.slice(0, 64);
}

/** FROZEN v1 text: do not edit. */
export function rulesTextV1(p: PriceRuleParams): string {
  const strike = strikeString(p.strike, p.strikeExpo);
  return [
    `Resolution Trust rules v1`,
    `Question: Will ${p.feedName} be above $${strike} at ${iso(p.endTs)}?`,
    `Resolves YES if and only if a fully verified Pyth price update for feed 0x${p.feedId} (${p.feedName}), ` +
      `with publish_time from ${p.endTs} (${iso(p.endTs)}) to ${p.endTs + p.windowSecs} (${iso(p.endTs + p.windowSecs)}) inclusive, ` +
      `has price strictly greater than ${p.strike} x 10^${p.strikeExpo} and a confidence interval no wider than ${p.maxConfBps} bps of its price. ` +
      `Otherwise it resolves NO.`,
    `The first such update submitted to the Resolution Trust program (${RT_PROGRAM_ID.toBase58()}) settles the market. ` +
      `Anyone may submit it. No person can choose or change the outcome, and these rules cannot be edited after commitment.`,
  ].join("\n");
}


export function rulesTextV2(p: PriceRuleParams): string {
  const strike = strikeString(p.strike, p.strikeExpo);
  const last = p.endTs + p.windowSecs;
  return [
    `Resolution Trust rules v2`,
    `Question: Will ${p.feedName} be above $${strike} at ${iso(p.endTs)}?`,
    `Candidate evidence: a fully verified Pyth price update for feed 0x${p.feedId} (${p.feedName}), ` +
      `with publish_time from ${p.endTs} (${iso(p.endTs)}) to ${last} (${iso(last)}) inclusive, ` +
      `and a confidence interval no wider than ${p.maxConfBps} bps of its price.`,
    `Selection: the candidate with the earliest publish_time wins. Anyone may submit candidates to the Resolution Trust program (${RT_PROGRAM_ID.toBase58()}); ` +
      `a submission replaces the recorded candidate only if its publish_time is strictly earlier, and a later or equal one is refused.`,
    `Outcome: the market resolves YES if and only if the winning candidate's price is strictly greater than ${p.strike} x 10^${p.strikeExpo}. Otherwise it resolves NO.`,
    `Finalization: anyone may finalize once ${p.windowSecs + FINALIZE_DELAY_SECS} seconds have passed since ${iso(p.endTs)}, and only if at least one candidate was submitted. ` +
      `No person can choose or change the outcome, and these rules cannot be edited after commitment.`,
  ].join('\n');
}

export const rulesText = (p: PriceRuleParams, version: RulesVersion = RULES_VERSION): string =>
  version === 1 ? rulesTextV1(p) : rulesTextV2(p);

export function sourcesDoc(p: PriceRuleParams, version: RulesVersion = RULES_VERSION) {
  return {
    version,
    sources: [
      {
        kind: "pyth-price-feed",
        feedId: `0x${p.feedId}`,
        feedName: p.feedName,
        receiverProgram: PYTH_RECEIVER_ID.toBase58(),
        pushAccount: p.feedId === SOL_USD_FEED_ID ? SOL_USD_PUSH.toBase58() : null,
        verification: "full",
      },
    ],
    settlementProgram: RT_PROGRAM_ID.toBase58(),
    marketProgram: PM_AMM_ID.toBase58(),
  };
}

export const rulesHash = (p: PriceRuleParams, version: RulesVersion = RULES_VERSION) => sha256(rulesText(p, version));
export const sourcesHash = (p: PriceRuleParams, version: RulesVersion = RULES_VERSION) => sha256(canonicalJson(sourcesDoc(p, version)));

/** Mirror of the on-chain rule: YES iff price * 10^expo > strike * 10^strikeExpo. */
export function evaluateRule(
  p: Pick<PriceRuleParams, "feedId" | "strike" | "strikeExpo" | "endTs" | "windowSecs" | "maxConfBps">,
  px: { feedId: string; price: bigint; conf: bigint; expo: number; publishTime: number },
): { ok: true; yes: boolean } | { ok: false; reason: string } {
  if (px.feedId !== p.feedId) return { ok: false, reason: "wrong feed" };
  if (px.publishTime < p.endTs) return { ok: false, reason: "before window" };
  if (px.publishTime > p.endTs + p.windowSecs) return { ok: false, reason: "after window" };
  if (px.price <= 0n) return { ok: false, reason: "non-positive price" };
  if (px.conf * 10_000n > px.price * BigInt(p.maxConfBps)) return { ok: false, reason: "confidence too wide" };
  const e = Math.min(px.expo, p.strikeExpo);
  const a = px.price * 10n ** BigInt(px.expo - e);
  const b = p.strike * 10n ** BigInt(p.strikeExpo - e);
  return { ok: true, yes: a > b };
}
