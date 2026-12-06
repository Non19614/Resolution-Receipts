/** Live counters computed from the chain: markets created, settled by the keeper, mismatches. Shared by `npm run stats` and the web app. */
import type { RtMarket } from "./read";
import { buildReceipt, type Receipt, type ReceiptContext } from "./receipt";

export interface Stats {
  created: number;
  settled: number;
  voided: number;
  settledByKeeper: number;
  settledByBuilder: number;
  settledByOther: number;
  open: number;
  stuck: number;
  /** settled or voided markets whose outcome disagrees with the committed rule or void invariants */
  mismatches: number;
  /** settled or voided markets where any receipt check fails (including a hash that no longer matches) */
  receiptFailures: number;
  earliestWins: number;
  legacy: number;
}

export function computeStats(markets: RtMarket[], ctx: ReceiptContext): { stats: Stats; receipts: Receipt[] } {
  const receipts = markets.map((m) => buildReceipt(m, ctx));
  const settled = receipts.filter((r) => r.phase === "settled");
  const voided = receipts.filter((r) => r.phase === "voided");
  const terminal = [...settled, ...voided];
  const stats: Stats = {
    created: markets.length,
    settled: settled.length,
    voided: voided.length,
    settledByKeeper: settled.filter((r) => r.settled!.settlerKind === "keeper").length,
    settledByBuilder: settled.filter((r) => r.settled!.settlerKind === "builder").length,
    settledByOther: settled.filter((r) => r.settled!.settlerKind === "other").length,
    open: receipts.filter((r) => ["before-event", "window-open", "awaiting-finalize", "finalizable"].includes(r.phase)).length,
    stuck: receipts.filter((r) => r.phase === "stuck").length,
    mismatches: terminal.filter((r) => r.failing.includes("outcome-recomputed") || r.failing.includes("void-verified")).length,
    receiptFailures: terminal.filter((r) => r.failing.length > 0).length,
    earliestWins: receipts.filter((r) => r.flow === "earliest-wins").length,
    legacy: receipts.filter((r) => r.flow === "legacy").length,
  };
  return { stats, receipts };
}
