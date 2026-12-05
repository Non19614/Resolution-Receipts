/**
 * npm run quote -- MARKET_ID
 * Prints the pm-AMM price and the resolution-risk score side by side.
 */
import fs from "node:fs";
import path from "node:path";
import { PublicKey } from "@solana/web3.js";
import { pmMarketState, provider } from "../chain";
import { rtInput } from "../inputs";
import { SUBSCORE_KEYS, score } from "../scorer";
import { RESULTS, ROOT, saveSnapshot } from "../store";
import { PM_AMM_ID } from "../config";
import { parseArgs, run } from "./args";

run(async () => {
  const { pos } = parseArgs();
  const id = pos[0];
  if (!id) throw new Error("usage: npm run quote -- MARKET_ID (pm-AMM market created through Resolution Trust)");
  const p = provider();
  const pmMarket = new PublicKey(id);
  const [state, input] = await Promise.all([pmMarketState(p, pmMarket), rtInput(p, pmMarket)]);
  const r = score(input);
  // Count successful pm-AMM swaps on this market from chain history (not from local logs).
  let swaps = 0;
  const sigs = await p.connection.getSignaturesForAddress(pmMarket, { limit: 200 }, "confirmed");
  for (const s of sigs) {
    if (s.err) continue;
    const t = await p.connection.getTransaction(s.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    const logs = t?.meta?.logMessages ?? [];
    for (let i = 0; i < logs.length - 1; i++)
      if (logs[i].startsWith(`Program ${PM_AMM_ID.toBase58()} invoke`) && logs[i + 1] === "Program log: Instruction: Swap") swaps++;
  }
  saveSnapshot({ input, result: r });
  const out = {
    market: id,
    observedAt: new Date(state.observedAt * 1000).toISOString(),
    pmAmm: {
      yesPrice: state.yesPrice,
      noPrice: state.yesPrice === null ? null : 1 - state.yesPrice,
      resolved: state.resolved,
      winningSide: state.winningSide === 1 ? "YES" : state.winningSide === 2 ? "NO" : null,
      endTs: state.endTs,
      openingYesPrice: state.initialPriceBps / 10_000,
      swapsOnChain: swaps,
    },
    risk: { score: r.score, band: r.band, subscores: r.subscores, methodVersion: r.methodVersion, inputsHash: r.inputsHash },
  };
  const dir = path.join(RESULTS, "quotes");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.json`);
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n");

  const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
  console.log(`market         ${input.title}`);
  if (out.pmAmm.yesPrice !== null) {
    const move = (out.pmAmm.yesPrice - out.pmAmm.openingYesPrice) * 100;
    console.log(`pm-AMM price   YES ${pct(out.pmAmm.yesPrice)}   NO ${pct(out.pmAmm.noPrice!)}   (live; opened YES ${pct(out.pmAmm.openingYesPrice)}, ${move >= 0 ? "+" : ""}${move.toFixed(2)} pts after ${swaps} on-chain swaps)`);
  }
  else if (out.pmAmm.resolved) {
    const yes = out.pmAmm.winningSide === "YES";
    console.log(`pm-AMM price   settled ${out.pmAmm.winningSide}: YES pays ${yes ? 1 : 0} mUSDC, NO pays ${yes ? 0 : 1} mUSDC (trading closed)`);
  } else console.log(`pm-AMM price   none: trading closed at ${new Date(state.endTs * 1000).toISOString()}, awaiting settlement`);
  console.log(`resolution risk ${r.score}/100 (${r.band})  ${SUBSCORE_KEYS.map((k) => `${k} ${r.subscores[k] ?? "n/a"}`).join(" · ")}`);
  console.log(`saved          ${path.relative(ROOT, file)}`);
});
