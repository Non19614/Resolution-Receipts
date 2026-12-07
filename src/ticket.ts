/**
 * Plain-language market ticket sentences derived directly from the committed Pyth rule
 * and live accrued pm-AMM reserves (buy YES, buy NO, and sell YES/NO before expiry).
 */
import { estimateSwapOutput } from "@pm-amm/sdk";
import { strikeString, type PriceRuleParams } from "./rules";
import { estimateSellOutput } from "./tx";

export interface PoolReserves {
  remaining: number;
  lEff: number;
  reserveYes: number;
  reserveNo: number;
}

export interface BuyTicket {
  side: "yes" | "no";
  costUsdc: number;
  payoutUsdc: number;
  minPayoutUsdc: number;
  sentence: string;
}

export interface SellTicket {
  side: "yes" | "no";
  shares: number;
  proceedsUsdc: number;
  minProceedsUsdc: number;
  sentence: string;
}

export function formatTicketUtc(endTs: number): string {
  const iso = new Date(endTs * 1000).toISOString();
  const date = iso.slice(0, 10);
  const hhmm = iso.slice(11, 16);
  const secs = iso.slice(17, 19);
  return secs === "00" ? `${date} ${hhmm} UTC` : `${date} ${hhmm}:${secs} UTC`;
}

function fmtAmount(n: number): string {
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
}

function conditionPhrase(rule: Pick<PriceRuleParams, "feedName" | "strike" | "strikeExpo" | "endTs">, side: "yes" | "no"): string {
  const strike = strikeString(rule.strike, rule.strikeExpo);
  const when = formatTicketUtc(rule.endTs);
  return side === "yes"
    ? `${rule.feedName} is above $${strike} at ${when}`
    : `${rule.feedName} is at or below $${strike} at ${when}`;
}

/**
 * Quote a buy order (YES or NO) and generate a plain-language ticket sentence.
 * Mirrors pm-AMM's 2% fee on the USDC input leg and 1:1 mUSDC payout per winning share.
 */
export function buildBuyTicket(
  rule: Pick<PriceRuleParams, "feedName" | "strike" | "strikeExpo" | "endTs">,
  reserves: PoolReserves,
  side: "yes" | "no",
  usdcAmount: number,
): BuyTicket | null {
  if (!(usdcAmount > 0) || reserves.remaining <= 0 || reserves.lEff <= 0) return null;
  const raw = Math.round(usdcAmount * 1e6);
  if (raw <= 0) return null;
  const est = estimateSwapOutput(reserves.reserveYes, reserves.reserveNo, reserves.lEff, raw * 0.98, side);
  if (!Number.isFinite(est.output) || est.output <= 0) return null;
  const payoutUsdc = est.output / 1e6;
  const minPayoutUsdc = Math.floor(est.output * 0.97) / 1e6;
  const sentence = `Costs ${fmtAmount(usdcAmount)} mUSDC. Pays ${fmtAmount(payoutUsdc)} mUSDC if ${conditionPhrase(rule, side)}. The rule was sealed on-chain before anyone traded.`;
  return { side, costUsdc: usdcAmount, payoutUsdc, minPayoutUsdc, sentence };
}

/**
 * Quote selling YES or NO shares before expiry and generate a plain-language ticket sentence.
 * Mirrors pm-AMM's closed-form sell output net of the 2% fee on the USDC output leg.
 */
export function buildSellTicket(
  rule: Pick<PriceRuleParams, "feedName" | "strike" | "strikeExpo" | "endTs">,
  reserves: PoolReserves,
  side: "yes" | "no",
  sharesAmount: number,
): SellTicket | null {
  if (!(sharesAmount > 0) || reserves.remaining <= 0 || reserves.lEff <= 0) return null;
  const raw = Math.round(sharesAmount * 1e6);
  if (raw <= 0) return null;
  const est = estimateSellOutput(reserves.reserveYes, reserves.reserveNo, reserves.lEff, raw, side);
  if (!Number.isFinite(est.output) || est.output <= 0) return null;
  const proceedsUsdc = est.output / 1e6;
  const minProceedsUsdc = Math.floor(est.output * 0.97) / 1e6;
  const label = side.toUpperCase();
  const sentence = `Sells ${fmtAmount(sharesAmount)} ${label} shares for about ${fmtAmount(proceedsUsdc)} mUSDC now (instead of ${fmtAmount(sharesAmount)} mUSDC if ${conditionPhrase(rule, side)}). The rule was sealed on-chain before anyone traded.`;
  return { side, shares: sharesAmount, proceedsUsdc, minProceedsUsdc, sentence };
}
