/**
 * Builds the M3 validation set exactly as docs/validation/PROTOCOL.md describes. Network access, no keys.
 * It never scores anything.
 *
 *   npx tsx scripts/build-validation-set.ts [--kalshi-only | --polymarket-only]   (each keeps the other arm's file as it is)
 *
 * Output (committed, so `npm run validate` is offline and keyless):
 *   data/validation/polymarket.jsonl.gz   one market per line, with its rules text, label, split and how it was selected
 *   data/validation/kalshi.jsonl.gz       Kalshi clean controls (and any documented positives, see PROTOCOL.md §2)
 *   data/validation/manifest.json         counts at every step, every drop, the file hashes
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createHash } from "node:crypto";
import type { Row } from "../src/priors";

const DATA = path.resolve(__dirname, "../data");
const OUT = path.join(DATA, "validation");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const h = (s: string) => createHash("sha256").update(s).digest("hex");
const rank = (id: string) => h("m3|" + id);
const isTest = (key: string) => parseInt(h("m3-split-v1|" + key).slice(0, 8), 16) % 10 < 3;
const EDIT_MARKER = /\b(update|updated|clarification|clarified|clarify|note:|edit:)\b/i;

async function get(url: string): Promise<any> {
  let err: unknown;
  for (let i = 0; i < 6; i++) {
    try {
      const res = await fetch(url, { headers: { accept: "application/json" } });
      if (res.ok) return await res.json();
      err = new Error(`HTTP ${res.status} ${url.slice(0, 120)}`);
    } catch (e) {
      err = e;
    }
    await sleep(1500 * (i + 1));
  }
  throw err;
}

interface Gamma { id: string; question: string; description: string; resolutionSource: string; endDate: string; closedTime: string; umaResolutionStatuses: string; slug: string; volumeNum: number; createdAt: string; events?: { id: string; slug: string }[] }
const manifest: Record<string, unknown> = { builtFrom: "docs/validation/PROTOCOL.md", drops: {} as Record<string, number> };
const drop = (reason: string, n = 1) => ((manifest.drops as Record<string, number>)[reason] = ((manifest.drops as Record<string, number>)[reason] ?? 0) + n);

async function fetchDetails(ids: string[]): Promise<Map<string, Gamma>> {
  const out = new Map<string, Gamma>();
  for (let i = 0; i < ids.length; i += 40) {
    const chunk = ids.slice(i, i + 40);
    const rows: Gamma[] = await get(`https://gamma-api.polymarket.com/markets?closed=true&limit=100&${chunk.map((x) => "id=" + x).join("&")}`);
    for (const r of rows) out.set(String(r.id), r);
    await sleep(300);
  }
  return out;
}

async function polymarket() {
  const rawRows: Row[] = zlib.gunzipSync(fs.readFileSync(path.join(DATA, "polymarket-closed.jsonl.gz"))).toString("utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  // The collector's one-day slices include both endpoints, so a market ending exactly at 00:00:00Z was collected twice.
  // Found after run 1 (docs/results/m3/run1-with-duplicates/README.md): work over distinct markets.
  const seenIds = new Set<string>();
  const rows = rawRows.filter((r) => (seenIds.has(r.id) ? false : (seenIds.add(r.id), true)));
  // the days the v2 priors used: recorded share >= 90%, end date through the cutoff
  const byDay = new Map<string, Row[]>();
  for (const r of rows) if (r.endDate) (byDay.get(r.endDate.slice(0, 10)) ?? byDay.set(r.endDate.slice(0, 10), []).get(r.endDate.slice(0, 10))!).push(r);
  const days = [...byDay.keys()].sort();
  const cutoff = new Date(new Date(days[days.length - 1] + "T00:00:00Z").getTime() - 3 * 86400_000).toISOString().slice(0, 10);
  const included = days.filter((d) => d <= cutoff && byDay.get(d)!.filter((r) => r.statuses.length).length / byDay.get(d)!.length >= 0.9);
  const pop = included.flatMap((d) => byDay.get(d)!).filter((r) => r.statuses.includes("proposed"));
  const pos = pop.filter((r) => r.statuses.includes("disputed"));
  const neg = pop.filter((r) => !r.statuses.includes("disputed"));
  manifest.population = { rawRows: rawRows.length, distinctMarkets: rows.length, duplicateRawRowsRemoved: rawRows.length - rows.length, days: included.length, from: included[0], to: included[included.length - 1], umaResolved: pop.length, disputed: pos.length, clean: neg.length };

  // --- positives: details, then at most 3 per event (lowest market-id hash)
  const pd = await fetchDetails(pos.map((r) => r.id));
  const posOK: { r: Row; g: Gamma }[] = [];
  for (const r of pos) {
    const g = pd.get(r.id);
    if (!g) { drop("positive: id not returned by the API"); continue; }
    if (!(g.description ?? "").trim()) { drop("positive: empty rules text"); continue; }
    if (!(JSON.parse(g.umaResolutionStatuses || "[]") as string[]).includes("disputed")) { drop("positive: label changed since the sample (no longer disputed)"); continue; }
    posOK.push({ r, g });
  }
  const evOf = (g: Gamma) => String(g.events?.[0]?.id ?? "m" + g.id);
  const disputedEvents = new Set(posOK.map(({ g }) => evOf(g)));
  const keptPos: { r: Row; g: Gamma; evRank: number }[] = [];
  const perEv = new Map<string, number>();
  for (const x of posOK.sort((a, b) => rank(a.r.id).localeCompare(rank(b.r.id)))) {
    const ev = evOf(x.g), n = perEv.get(ev) ?? 0;
    if (n >= 3) { drop("positive: over the cap of 3 per event"); continue; }
    perEv.set(ev, n + 1);
    keptPos.push({ ...x, evRank: n + 1 });
  }
  const month = (r: Row) => r.endDate!.slice(0, 7);
  const posByMonth = new Map<string, number>();
  for (const x of keptPos) posByMonth.set(month(x.r), (posByMonth.get(month(x.r)) ?? 0) + 1);

  // --- controls: per month, 3 per kept positive, hash order, at most 3 per event, never from a disputed event
  const ctrl: { r: Row; g: Gamma; evRank: number }[] = [];
  const ctrlPerEv = new Map<string, number>();
  for (const [m, np] of [...posByMonth].sort()) {
    const need = np * 3;
    const pool = neg.filter((r) => month(r) === m).sort((a, b) => rank(a.id).localeCompare(rank(b.id)));
    let taken = 0, cursor = 0;
    while (taken < need && cursor < pool.length) {
      const batch = pool.slice(cursor, cursor + Math.max(60, need));
      cursor += batch.length;
      const d = await fetchDetails(batch.map((r) => r.id));
      for (const r of batch) {
        if (taken >= need) break;
        const g = d.get(r.id);
        if (!g) { drop("control: id not returned by the API"); continue; }
        if (!(g.description ?? "").trim()) { drop("control: empty rules text"); continue; }
        const st = JSON.parse(g.umaResolutionStatuses || "[]") as string[];
        if (!st.includes("proposed") || st.includes("disputed")) { drop("control: label changed since the sample"); continue; }
        const ev = evOf(g);
        if (disputedEvents.has(ev)) { drop("control: from an event that contains a disputed market"); continue; }
        const n = ctrlPerEv.get(ev) ?? 0;
        if (n >= 3) { drop("control: over the cap of 3 per event"); continue; }
        ctrlPerEv.set(ev, n + 1);
        ctrl.push({ r, g, evRank: n + 1 });
        taken++;
      }
    }
    if (taken < need) drop(`control: month ${m} short by ${need - taken}`, need - taken);
    console.log("month", m, "positives", np, "controls", taken, "of", need);
  }

  const rec = (x: { r: Row; g: Gamma; evRank: number }, label: "disputed" | "clean") => {
    const g = x.g, ev = evOf(g), slug = g.events?.[0]?.slug;
    return {
      venue: "polymarket", id: String(g.id), eventId: ev, label,
      question: g.question, rulesText: g.description, resolutionSource: g.resolutionSource || null,
      endDate: g.endDate, closedTime: g.closedTime, statuses: JSON.parse(g.umaResolutionStatuses || "[]") as string[],
      volumeNum: g.volumeNum ?? null, createdAt: g.createdAt ?? null,
      editMarker: EDIT_MARKER.test(g.description),
      split: isTest(ev) ? "test" : "dev",
      source: { market: slug ? `https://polymarket.com/event/${slug}` : null, api: `https://gamma-api.polymarket.com/markets?closed=true&id=${g.id}` },
      selection: { pool: label === "disputed" ? "all disputed markets, max 3 per event" : `clean control matched on end-date month ${month(x.r)}`, hash: rank(g.id), eventRank: x.evRank },
    };
  };
  const out = [...keptPos.map((x) => rec(x, "disputed")), ...ctrl.map((x) => rec(x, "clean"))];
  const lines = out.map((o) => JSON.stringify(o)).join("\n") + "\n";
  fs.writeFileSync(path.join(OUT, "polymarket.jsonl.gz"), zlib.gzipSync(Buffer.from(lines), { level: 9 }));
  const cnt = (f: (o: (typeof out)[number]) => boolean) => out.filter(f).length;
  manifest.polymarket = {
    markets: out.length, disputed: cnt((o) => o.label === "disputed"), clean: cnt((o) => o.label === "clean"),
    dev: { disputed: cnt((o) => o.split === "dev" && o.label === "disputed"), clean: cnt((o) => o.split === "dev" && o.label === "clean") },
    test: { disputed: cnt((o) => o.split === "test" && o.label === "disputed"), clean: cnt((o) => o.split === "test" && o.label === "clean") },
    events: new Set(out.map((o) => o.eventId)).size, disputedEvents: new Set(out.filter((o) => o.label === "disputed").map((o) => o.eventId)).size,
    withEditMarker: { disputed: cnt((o) => o.editMarker && o.label === "disputed"), clean: cnt((o) => o.editMarker && o.label === "clean") },
    sha256OfUncompressed: h(lines),
  };
}

const KALSHI = "https://api.elections.kalshi.com/trade-api/v2";
const seriesOf = (m: any) => String(m.event_ticker ?? m.ticker).split("-")[0];

/** Documented controversial Kalshi resolutions (PROTOCOL.md amendment A2). Sources were read in full, not taken from a search snippet. */
const KALSHI_CASES = [
  {
    eventTicker: "KXKHAMENEIOUT-AKHA",
    why: "All markets that were open at the time settled at a price (result 'scalar') after Khamenei's death instead of yes or no; Kalshi paid out the last traded price before the death and later reimbursed fees and entry cost for traders who bought after it.",
    reports: ["https://thehill.com/policy/technology/5769687-khamenei-ouster-market-controversy/amp"],
  },
  {
    eventTicker: "KXPERFORMSUPERBOWLB-26",
    only: "KXPERFORMSUPERBOWLB-26-CAR",
    why: "Settled at the last price before trading paused ($0.26) instead of yes or no, citing ambiguity over whether Cardi B's appearance was a qualifying 'performance'; a Yes holder filed a CFTC complaint (reported secondhand).",
    reports: ["https://fortune.com/2026/02/11/did-cardi-b-perform-at-super-bowl-prop-bet-kalshi-polymarket/"],
  },
];

async function kalshi() {
  const caseSeries = new Set(KALSHI_CASES.map((c) => c.eventTicker.split("-")[0]));
  // --- positives: the documented cases, markets that settled at a price; at most 3 per event (lowest hash)
  const positives: any[] = [];
  for (const c of KALSHI_CASES) {
    const d = await get(`${KALSHI}/historical/markets?limit=200&event_ticker=${c.eventTicker}`);
    const ms = (d.markets as any[]).filter((m) => m.result === "scalar" && (!c.only || m.ticker === c.only)).sort((a, b) => rank(a.ticker).localeCompare(rank(b.ticker)));
    ms.slice(0, 3).forEach((m, i) => positives.push({ m, c, evRank: i + 1 }));
    if (ms.length > 3) drop("kalshi positive: over the cap of 3 per event", ms.length - 3);
    await sleep(400);
  }
  // --- controls (amendment A1): the events listing with nested markets is far more diverse than the plain markets listing
  const all: any[] = [];
  let cursor = "";
  for (let p = 0; p < 6; p++) {
    const d = await get(`${KALSHI}/events?status=settled&limit=200&with_nested_markets=true${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    for (const e of d.events) for (const m of e.markets ?? []) all.push({ ...m, event_ticker: m.event_ticker ?? e.event_ticker, series_ticker: e.series_ticker });
    cursor = d.cursor;
    if (!cursor) break;
    await sleep(400);
  }
  const eligible = all.filter((m) => `${m.rules_primary ?? ""}`.trim().length >= 120 && (m.result === "yes" || m.result === "no") && !caseSeries.has(seriesOf(m)));
  const perSeries = new Map<string, number>();
  const controls: any[] = [];
  for (const m of eligible.sort((a, b) => rank(a.ticker).localeCompare(rank(b.ticker)))) {
    if (controls.length >= 150) break;
    const sr = seriesOf(m), n = perSeries.get(sr) ?? 0;
    if (n >= 2) continue;
    perSeries.set(sr, n + 1);
    controls.push({ m, evRank: n + 1 });
  }
  const mk = (m: any, label: "disputed" | "clean", extra: Record<string, unknown>, selection: Record<string, unknown>) => ({
    venue: "kalshi", id: m.ticker, eventId: seriesOf(m), label,
    question: m.title, rulesText: [m.rules_primary, m.rules_secondary].filter(Boolean).join("\n\n"),
    endDate: m.close_time, closedTime: m.settlement_ts ?? null, result: m.result,
    split: isTest(seriesOf(m)) ? "test" : "dev",
    source: { market: `https://kalshi.com/markets/${seriesOf(m).toLowerCase()}`, api: `${KALSHI}/${label === "disputed" ? "historical/" : ""}markets/${m.ticker}`, ...extra },
    selection,
  });
  const out = [
    ...positives.map(({ m, c, evRank }) => mk(m, "disputed", { reports: c.reports }, { pool: `documented controversial Kalshi resolution (amendment A2): ${c.why}`, hash: rank(m.ticker), eventRank: evRank })),
    ...controls.map(({ m, evRank }) => mk(m, "clean", {}, { pool: "settled Kalshi events with nested markets: rules text >= 120 chars, result yes/no, at most 2 per series prefix, first 150 by hash (amendment A1)", hash: rank(m.ticker), eventRank: evRank })),
  ];
  const lines = out.map((o) => JSON.stringify(o)).join("\n") + "\n";
  fs.writeFileSync(path.join(OUT, "kalshi.jsonl.gz"), zlib.gzipSync(Buffer.from(lines), { level: 9 }));
  manifest.kalshi = {
    marketsListed: all.length, eligibleControls: eligible.length, controls: controls.length, series: perSeries.size,
    positives: positives.length, positiveEvents: new Set(positives.map((x) => x.m.event_ticker)).size,
    dev: { positives: out.filter((o) => o.split === "dev" && o.label === "disputed").length, controls: out.filter((o) => o.split === "dev" && o.label === "clean").length },
    test: { positives: out.filter((o) => o.split === "test" && o.label === "disputed").length, controls: out.filter((o) => o.split === "test" && o.label === "clean").length },
    note: "positives are documented controversial resolutions, not a machine-readable dispute record (none exists); too few for any rate",
    sha256OfUncompressed: h(lines),
  };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const kalshiOnly = process.argv.includes("--kalshi-only");
  const polyOnly = process.argv.includes("--polymarket-only");
  const old = path.join(OUT, "manifest.json");
  if ((kalshiOnly || polyOnly) && fs.existsSync(old)) {
    const prev = JSON.parse(fs.readFileSync(old, "utf8"));
    if (kalshiOnly) Object.assign(manifest, prev, { drops: { ...(prev.drops ?? {}) } });
    else { manifest.kalshi = prev.kalshi; manifest.drops = Object.fromEntries(Object.entries(prev.drops ?? {}).filter(([k]) => k.startsWith("kalshi"))); }
  }
  manifest.builtAt = new Date().toISOString();
  if (!kalshiOnly) await polymarket();
  if (!polyOnly) {
    for (const k of Object.keys(manifest.drops as object)) if (k.startsWith("kalshi")) delete (manifest.drops as Record<string, number>)[k];
    await kalshi();
  }
  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(JSON.stringify(manifest, null, 2));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
