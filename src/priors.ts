/**
 * Derives the Polymarket venue figures of scoring method v2 from the raw rows collected by
 * scripts/collect-polymarket.ts (data/polymarket-closed.jsonl). Pure: output depends only on the bytes given.
 *
 * Definitions (documented in docs/method.md):
 * - A row is "recorded" if Polymarket's `umaResolutionStatuses` history is non-empty. Gamma did not record the
 *   history for older markets, so a day only counts if >= 90% of its rows are recorded.
 * - The last 3 days before the data ends are excluded: a market closed that recently can still have a dispute
 *   pending, so including them would undercount disputes.
 * - umaResolved = recorded rows whose history contains "proposed" (a UMA proposal happened).
 * - disputed = umaResolved rows whose history contains "disputed" at least once.
 * - disputeRate = disputed / umaResolved, with a Wilson 95% interval.
 * - delay = closedTime - endDate in hours for umaResolved rows (negative values, i.e. resolved before the
 *   scheduled end, count as 0). p50 and p90 by the nearest-rank method.
 */
import { sha256Hex } from "./hash";

export interface Row { id: string; endDate: string | null; closedTime: string | null; statuses: string[] }

export function wilson(k: number, n: number, z = 1.96): [number, number] {
  const p = k / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

export function computePriors(raw: Buffer) {
  const rows: Row[] = raw.toString("utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const byDay = new Map<string, Row[]>();
  for (const r of rows) {
    if (!r.endDate) continue;
    const d = r.endDate.slice(0, 10);
    (byDay.get(d) ?? byDay.set(d, []).get(d)!).push(r);
  }
  const days = [...byDay.keys()].sort();
  const lastDay = days[days.length - 1];
  const cutoff = new Date(new Date(lastDay + "T00:00:00Z").getTime() - 3 * 86400_000).toISOString().slice(0, 10);
  const recordedShare = (rs: Row[]) => rs.filter((r) => r.statuses.length > 0).length / rs.length;
  const includedDays = days.filter((d) => d <= cutoff && recordedShare(byDay.get(d)!) >= 0.9);
  const included = includedDays.flatMap((d) => byDay.get(d)!);
  const resolved = included.filter((r) => r.statuses.includes("proposed"));
  const disputed = resolved.filter((r) => r.statuses.includes("disputed"));
  const delays = resolved
    .filter((r) => r.endDate && r.closedTime)
    .map((r) => Math.max(0, (Date.parse(r.closedTime!.replace(" ", "T").replace(/\+00$/, "Z")) - Date.parse(r.endDate!)) / 3600_000))
    .filter((h) => Number.isFinite(h))
    .sort((a, b) => a - b);
  const rank = (q: number) => delays[Math.min(delays.length - 1, Math.ceil(q * delays.length) - 1)];
  return {
    version: 2,
    polymarket: {
      disputeRate: r6(disputed.length / resolved.length),
      umaResolved: resolved.length,
      disputed: disputed.length,
      wilson95: wilson(disputed.length, resolved.length).map(r6),
      delayHoursP50: r6(rank(0.5)),
      delayHoursP90: r6(rank(0.9)),
      delayN: delays.length,
      window: { from: includedDays[0], to: includedDays[includedDays.length - 1], days: includedDays.length },
    },
    provenance: {
      source: "Polymarket Gamma API, GET https://gamma-api.polymarket.com/markets/keyset?closed=true&limit=100&end_date_min=D&end_date_max=D+1, first page per day",
      fields: "umaResolutionStatuses, endDate, closedTime",
      rawFile: "data/polymarket-closed.jsonl.gz (gzip of the collector output data/polymarket-closed.jsonl; rawSha256 is of the uncompressed bytes)",
      rawSha256: sha256Hex(raw),
      rawRows: rows.length,
      rawDays: days.length,
      dataThroughEndDate: lastDay,
      excludedLast: "3 days",
      recordedShareRequired: 0.9,
      sampling: "up to 100 markets per end-date day (the first page of the API's default order); not a random sample",
      collector: "scripts/collect-polymarket.ts",
    },
  };
}
