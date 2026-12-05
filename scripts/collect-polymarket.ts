/**
 * Collects closed Polymarket markets from Polymarket's own Gamma API, sliced by
 * end date (the API caps offset pagination, so we use /markets/keyset with a
 * one-day end_date window and take the first page of up to 100 markets per day).
 *
 * npx tsx scripts/collect-polymarket.ts [FROM=2025-06-01] [TO=2026-12-04]
 *
 * Output: data/polymarket-closed.jsonl, one market per line:
 *   {id, endDate, closedTime, statuses}
 * `statuses` is Gamma's `umaResolutionStatuses`: the history of UMA oracle
 * states for the market ("proposed", "disputed", ...). It is empty for markets
 * that closed before Gamma began recording it. Resumable: days already present
 * in data/polymarket-closed.progress.json are skipped.
 */
import fs from "node:fs";
import path from "node:path";

const OUT = path.resolve(__dirname, "../data/polymarket-closed.jsonl");
const PROGRESS = path.resolve(__dirname, "../data/polymarket-closed.progress.json");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string): Promise<any> {
  let err: unknown;
  for (let i = 0; i < 6; i++) {
    try {
      const res = await fetch(url, { headers: { accept: "application/json" } });
      if (res.ok) return await res.json();
      err = new Error(`HTTP ${res.status}`);
    } catch (e) {
      err = e;
    }
    await sleep(1500 * (i + 1));
  }
  throw err;
}

(async () => {
  const from = process.argv[2] ?? "2025-06-01";
  const to = process.argv[3] ?? "2026-12-04";
  const done: Record<string, number> = fs.existsSync(PROGRESS) ? JSON.parse(fs.readFileSync(PROGRESS, "utf8")) : {};
  for (let d = new Date(from + "T00:00:00Z"); d <= new Date(to + "T00:00:00Z"); d = new Date(d.getTime() + 86400_000)) {
    const day = d.toISOString().slice(0, 10);
    if (day in done) continue;
    const next = new Date(d.getTime() + 86400_000).toISOString().slice(0, 10);
    const url = `https://gamma-api.polymarket.com/markets/keyset?closed=true&limit=100&end_date_min=${day}&end_date_max=${next}`;
    const body = await get(url);
    const lines = (body.markets as any[]).map((m) =>
      JSON.stringify({
        id: m.id,
        endDate: m.endDate ?? null,
        closedTime: m.closedTime ?? null,
        statuses: JSON.parse(m.umaResolutionStatuses || "[]"),
      }),
    );
    if (lines.length) fs.appendFileSync(OUT, lines.join("\n") + "\n");
    done[day] = lines.length;
    fs.writeFileSync(PROGRESS, JSON.stringify(done));
    if (Object.keys(done).length % 20 === 0) console.log(day, "markets so far", Object.values(done).reduce((a, b) => a + b, 0));
    await sleep(400);
  }
  console.log("done", Object.values(done).reduce((a, b) => a + b, 0), "markets over", Object.keys(done).length, "days");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
