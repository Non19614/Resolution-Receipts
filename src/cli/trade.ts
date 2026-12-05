/**
 * npm run trade -- MARKET yes|no AMOUNT_MUSDC
 * Buys YES or NO on a pm-AMM market with mUSDC, with at most 3% slippage
 * against the pm-AMM SDK's own quote (after the 2% fee).
 */
import { PublicKey } from "@solana/web3.js";
import { estimateSwapOutput, i80f48ToNumber } from "@pm-amm/sdk";
import { ensureMusdc, hasWallet, pmClient, pmMarketState, provider } from "../chain";
import { WALLET_PATH, explorerTx } from "../config";
import { appendLog } from "../store";
import { parseArgs, run } from "./args";

run(async () => {
  const { pos } = parseArgs();
  const [id, side, amt] = pos;
  const amount = Number(amt);
  if (!id || !["yes", "no"].includes(side) || !(amount > 0)) throw new Error("usage: npm run trade -- MARKET yes|no AMOUNT_MUSDC");
  if (!hasWallet()) throw new Error(`trading needs a funded devnet wallet at ${WALLET_PATH} (set RT_WALLET)`);
  const p = provider();
  const market = new PublicKey(id);
  const m = await pmClient(p).fetchMarket(market);
  if (!m) throw new Error("market not found");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const a = m as any;
  const remaining = Number(a.endTs.toString()) - Date.now() / 1000;
  if (remaining <= 0) throw new Error("trading has closed for this market");
  const raw = Math.round(amount * 1e6);
  const lEff = i80f48ToNumber(a.lZero) * Math.sqrt(remaining);
  const est = estimateSwapOutput(i80f48ToNumber(a.reserveYes), i80f48ToNumber(a.reserveNo), lEff, raw * 0.98, side as "yes" | "no");
  const minOut = Math.floor(est.output * 0.97);
  await ensureMusdc(p, amount);
  const before = await pmMarketState(p, market);
  const sig = await pmClient(p).send.swap(market, side === "yes" ? "usdcToYes" : "usdcToNo", raw, minOut);
  const after = await pmMarketState(p, market);
  appendLog("trades.jsonl", { at: Math.floor(Date.now() / 1000), market: id, side, amountUsdc: amount, minOut, yesBefore: before.yesPrice, yesAfter: after.yesPrice, tx: sig });
  console.log(`bought     ${side.toUpperCase()} with ${amount} mUSDC (quoted ${(est.output / 1e6).toFixed(4)}, min ${(minOut / 1e6).toFixed(4)})`);
  console.log(`pm-AMM YES ${(before.yesPrice! * 100).toFixed(2)}% -> ${(after.yesPrice! * 100).toFixed(2)}%`);
  console.log(`tx         ${explorerTx(sig)}`);
});
