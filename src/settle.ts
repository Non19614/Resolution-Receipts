/** Pure settlement check: does what was recorded and what pm-AMM paid match the committed rule? */
export type Side = 0 | 1 | 2 | 3; // 0 unresolved, 1 YES, 2 NO, 3 VOID (Resolution Trust only; pm-AMM stays unresolved)

export const sideName = (n: number) => (n === 1 ? "YES" : n === 2 ? "NO" : n === 3 ? "VOID" : "UNRESOLVED");

export interface SettlementCheck {
  match: boolean;
  expected: Side;
  problems: string[];
}

export function checkSettlement(args: {
  recordOutcome: number;
  pmResolved: boolean;
  pmWinningSide: number;
  recomputed: { ok: true; yes: boolean } | { ok: false; reason: string };
}): SettlementCheck {
  const problems: string[] = [];
  const expected: Side = args.recomputed.ok ? (args.recomputed.yes ? 1 : 2) : 0;
  if (!args.recomputed.ok) problems.push(`recorded settlement price is not valid evidence under the rule (${args.recomputed.reason})`);
  if (!args.pmResolved) problems.push("pm-AMM market is not resolved");
  if (args.recordOutcome !== expected) problems.push(`record says ${sideName(args.recordOutcome)}, rule says ${sideName(expected)}`);
  if (args.pmWinningSide !== expected) problems.push(`pm-AMM paid ${sideName(args.pmWinningSide)}, rule says ${sideName(expected)}`);
  return { match: problems.length === 0, expected, problems };
}

/** Pure check for a voided market: record must say VOID (3), pm-AMM must stay unresolved, and no evidence was recorded. */
export function checkVoid(args: {
  recordOutcome: number;
  pmResolved: boolean;
  pmWinningSide: number;
  bestPublishTime: number;
}): { match: boolean; problems: string[] } {
  const problems: string[] = [];
  if (args.recordOutcome !== 3) problems.push(`record says ${sideName(args.recordOutcome)}, expected VOID`);
  if (args.pmResolved) problems.push(`pm-AMM market resolved (${sideName(args.pmWinningSide)}) even though record is VOID`);
  if (args.pmWinningSide !== 0) problems.push(`pm-AMM winning side is ${sideName(args.pmWinningSide)}, expected UNRESOLVED`);
  if (args.bestPublishTime !== 0) problems.push(`evidence was recorded (publish_time ${args.bestPublishTime}), so market should not be VOID`);
  return { match: problems.length === 0, problems };
}
