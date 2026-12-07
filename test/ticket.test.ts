import assert from "node:assert/strict";
import test from "node:test";
import { estimateSwapOutput } from "@pm-amm/sdk";
import { buildBuyTicket, buildSellTicket, formatTicketUtc } from "../src/ticket";
import { estimateSellOutput } from "../src/tx";

const RULE = {
  feedName: "SOL/USD",
  strike: 6188n,
  strikeExpo: -2,
  endTs: Date.UTC(2026, 11, 16, 0, 0, 0) / 1000, // 2026-12-16 00:00 UTC
};

// Symmetric 50/50 pm-AMM pool with L = 25_000_000 micro-units
const L = 25_000_000;
const R50 = L * (1 / Math.sqrt(2 * Math.PI));
const POOL_50_50 = { remaining: 3600, lEff: L, reserveYes: R50, reserveNo: R50 };

test("formatTicketUtc prints clean UTC timestamp without trailing :00 seconds", () => {
  assert.equal(formatTicketUtc(RULE.endTs), "2026-12-16 00:00 UTC");
  assert.equal(formatTicketUtc(RULE.endTs + 45), "2026-12-16 00:00:45 UTC");
});

test("buildBuyTicket matches pm-AMM estimateSwapOutput math for YES and NO", () => {
  const usdc = 2;
  const expectedYes = estimateSwapOutput(POOL_50_50.reserveYes, POOL_50_50.reserveNo, POOL_50_50.lEff, usdc * 1e6 * 0.98, "yes").output / 1e6;
  const expectedNo = estimateSwapOutput(POOL_50_50.reserveYes, POOL_50_50.reserveNo, POOL_50_50.lEff, usdc * 1e6 * 0.98, "no").output / 1e6;

  const yes = buildBuyTicket(RULE, POOL_50_50, "yes", usdc)!;
  const no = buildBuyTicket(RULE, POOL_50_50, "no", usdc)!;

  assert.ok(Math.abs(yes.payoutUsdc - expectedYes) < 1e-6);
  assert.ok(Math.abs(no.payoutUsdc - expectedNo) < 1e-6);
  assert.ok(Math.abs(yes.payoutUsdc - no.payoutUsdc) < 1e-6, "50/50 pool pays identically on YES and NO");
  assert.ok(yes.payoutUsdc > usdc && yes.payoutUsdc < usdc * 2, `expected payout between cost and 2x cost, got ${yes.payoutUsdc}`);

  assert.equal(
    yes.sentence,
    `Costs 2.00 mUSDC. Pays ${expectedYes.toFixed(2)} mUSDC if SOL/USD is above $61.88 at 2026-12-16 00:00 UTC. The rule was sealed on-chain before anyone traded.`,
  );
  assert.equal(
    no.sentence,
    `Costs 2.00 mUSDC. Pays ${expectedNo.toFixed(2)} mUSDC if SOL/USD is at or below $61.88 at 2026-12-16 00:00 UTC. The rule was sealed on-chain before anyone traded.`,
  );
});

test("buildBuyTicket reflects skewed pm-AMM odds (higher YES probability -> lower YES payout, higher NO payout)", () => {
  // Skew reserves so YES is dearer (smaller reserveYes, larger reserveNo)
  const skewed = { remaining: 3600, lEff: L, reserveYes: R50 * 0.65, reserveNo: R50 * 1.45 };
  const yes = buildBuyTicket(RULE, skewed, "yes", 2)!;
  const no = buildBuyTicket(RULE, skewed, "no", 2)!;
  assert.ok(no.payoutUsdc > yes.payoutUsdc, `expected NO payout (${no.payoutUsdc}) > YES payout (${yes.payoutUsdc}) when YES is favoured`);
});

test("buildSellTicket matches pm-AMM estimateSellOutput math for YES and NO", () => {
  const shares = 1.5;
  const expectedYes = estimateSellOutput(POOL_50_50.reserveYes, POOL_50_50.reserveNo, POOL_50_50.lEff, shares * 1e6, "yes").output / 1e6;
  const expectedNo = estimateSellOutput(POOL_50_50.reserveYes, POOL_50_50.reserveNo, POOL_50_50.lEff, shares * 1e6, "no").output / 1e6;

  const yes = buildSellTicket(RULE, POOL_50_50, "yes", shares)!;
  const no = buildSellTicket(RULE, POOL_50_50, "no", shares)!;

  assert.ok(Math.abs(yes.proceedsUsdc - expectedYes) < 1e-6);
  assert.ok(Math.abs(no.proceedsUsdc - expectedNo) < 1e-6);
  assert.ok(yes.proceedsUsdc > 0 && yes.proceedsUsdc < shares * 0.5, "50/50 sell proceeds must be below 0.5 mUSDC/share after fee & impact");
  assert.equal(
    yes.sentence,
    `Sells 1.50 YES shares for about ${expectedYes.toFixed(2)} mUSDC now (instead of 1.50 mUSDC if SOL/USD is above $61.88 at 2026-12-16 00:00 UTC). The rule was sealed on-chain before anyone traded.`,
  );
  assert.equal(
    no.sentence,
    `Sells 1.50 NO shares for about ${expectedNo.toFixed(2)} mUSDC now (instead of 1.50 mUSDC if SOL/USD is at or below $61.88 at 2026-12-16 00:00 UTC). The rule was sealed on-chain before anyone traded.`,
  );
});

test("ticket builders return null on non-positive amounts or expired/closed pools", () => {
  assert.equal(buildBuyTicket(RULE, POOL_50_50, "yes", 0), null);
  assert.equal(buildBuyTicket(RULE, POOL_50_50, "no", -5), null);
  assert.equal(buildBuyTicket(RULE, { ...POOL_50_50, remaining: 0 }, "yes", 2), null);
  assert.equal(buildSellTicket(RULE, POOL_50_50, "yes", 0), null);
  assert.equal(buildSellTicket(RULE, { ...POOL_50_50, lEff: 0 }, "no", 1), null);
});
