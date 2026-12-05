/** Pure settlement check: does what was recorded and what pm-AMM paid match the committed rule? */
export type Side = 0 | 1 | 2; // 0 unresolved, 1 YES, 2 NO (pm-AMM and Resolution Trust use the same encoding)

export const sideName = (n: number) => (n === 1 ? "YES" : n === 2 ? "NO" : "UNRESOLVED");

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
