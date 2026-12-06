/**
 * npm run stats [-- --json]
 * The live counters, from the chain: markets created, settled by the keeper, mismatches. Read-only, no wallet.
 */
import fs from "node:fs";
import path from "node:path";
import { Connection } from "@solana/web3.js";
import { RPC_URL } from "../config";
import { listMarkets, programInstructions, readUpgradeAuthority } from "../read";
import { computeStats } from "../stats";
import { parseArgs, run } from "./args";

run(async () => {
  const { flags } = parseArgs();
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "../../config/keepers.json"), "utf8"));
  const conn = new Connection(RPC_URL, "confirmed");
  const [markets, up] = await Promise.all([listMarkets(conn), readUpgradeAuthority(conn)]);
  const { stats, receipts } = computeStats(markets, { now: Math.floor(Date.now() / 1000), upgradeAuthority: up.authority ? up.authority.toBase58() : null, keepers: cfg.keepers, builder: cfg.builder, instructions: programInstructions() });
  if (flags.json) return void console.log(JSON.stringify({ stats, markets: receipts.map((r) => ({ market: r.market, flow: r.flow, phase: r.phase, failing: r.failing, settled: r.settled })) }, null, 2));
  console.log("Resolution Trust, live from devnet");
  console.log(`  markets created          ${stats.created}   (${stats.earliestWins} earliest-wins, ${stats.legacy} legacy)`);
  console.log(`  settled                  ${stats.settled}`);
  console.log(`    by a keeper wallet     ${stats.settledByKeeper}   (${cfg.keepers.map((k: { pubkey: string }) => k.pubkey.slice(0, 8) + "…").join(", ")})`);
  console.log(`    by the builder wallet  ${stats.settledByBuilder}   (the keeper CLI during development, or by hand)`);
  console.log(`    by another wallet      ${stats.settledByOther}`);
  console.log(`  voided                   ${stats.voided}`);
  console.log(`  open                     ${stats.open}`);
  console.log(`  awaiting void (no update)${stats.stuck}`);
  console.log(`  mismatches               ${stats.mismatches}   (settled or voided markets that disagree with the committed rule)`);
  console.log(`  receipt failures         ${stats.receiptFailures}   (settled or voided markets where any check fails)`);
  console.log(`  program upgrade authority ${up.authority ? up.authority.toBase58() + " (NOT frozen)" : "frozen"}`);
  console.log("\n  market                                        flow           phase               settled by");
  for (const r of receipts) console.log(`  ${r.market.padEnd(45)} ${r.flow.padEnd(14)} ${r.phase.padEnd(19)} ${r.settled ? `${r.settled.outcome} by ${r.settled.settlerKind}` : r.voided ? `VOID by ${r.voided.settlerKind}` : "-"}${r.failing.length ? "   FAILING: " + r.failing.join(",") : ""}`);
});
