/**
 * The validation set is auditable: every selection, split and cap in docs/validation/PROTOCOL.md is re-applied here to the
 * committed rows, so a row that does not follow the protocol fails the test.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createHash } from "node:crypto";

const DIR = path.join(__dirname, "../data/validation");
const h = (s: string) => createHash("sha256").update(s).digest("hex");
const load = (f: string) => { const raw = zlib.gunzipSync(fs.readFileSync(path.join(DIR, f))).toString("utf8"); return { raw, rows: raw.split("\n").filter(Boolean).map((l) => JSON.parse(l)) }; };
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, "manifest.json"), "utf8"));
const poly = load("polymarket.jsonl.gz"), kal = load("kalshi.jsonl.gz");
const all = [...poly.rows, ...kal.rows];

test("the committed files are the ones the manifest describes", () => {
  assert.equal(h(poly.raw), manifest.polymarket.sha256OfUncompressed);
  assert.equal(h(kal.raw), manifest.kalshi.sha256OfUncompressed);
  assert.equal(poly.rows.length, manifest.polymarket.markets);
  assert.equal(poly.rows.filter((r) => r.label === "disputed").length, manifest.polymarket.disputed);
  assert.equal(kal.rows.filter((r) => r.label === "disputed").length, manifest.kalshi.positives);
  assert.equal(kal.rows.filter((r) => r.label === "clean").length, manifest.kalshi.controls);
});

test("every row has a rules text, a label, a source link and a recorded selection", () => {
  for (const r of all) {
    assert.ok(r.rulesText.trim().length > 0, `${r.id}: empty rules`);
    assert.ok(r.label === "disputed" || r.label === "clean", r.id);
    assert.ok(/^https:\/\//.test(r.source.api), `${r.id}: no API source link`);
    assert.ok(r.selection.pool && r.selection.hash, `${r.id}: selection not recorded`);
    assert.equal(r.selection.hash, h("m3|" + r.id), `${r.id}: recorded selection hash is not sha256("m3|"+id)`);
  }
  for (const r of kal.rows.filter((x) => x.label === "disputed")) assert.ok(r.source.reports.length >= 1 && r.result === "scalar", `${r.id}: a Kalshi positive needs a report and a price settlement`);
});

test("the split is the registered one, and no event is on both sides", () => {
  for (const r of all) {
    const test = parseInt(h("m3-split-v1|" + r.eventId).slice(0, 8), 16) % 10 < 3;
    assert.equal(r.split, test ? "test" : "dev", `${r.id}: wrong split`);
  }
  for (const rows of [poly.rows, kal.rows]) {
    const side = new Map<string, string>();
    for (const r of rows) { assert.ok(!side.has(r.eventId) || side.get(r.eventId) === r.split, `event ${r.eventId} on both sides`); side.set(r.eventId, r.split); }
  }
});

test("labels follow the registered rules; caps per event hold; controls never come from a disputed event", () => {
  for (const r of poly.rows) {
    assert.ok(r.statuses.includes("proposed"), `${r.id}`);
    assert.equal(r.statuses.includes("disputed"), r.label === "disputed", `${r.id}: label does not match the status history`);
  }
  for (const rows of [poly.rows, kal.rows]) for (const label of ["disputed", "clean"]) {
    const per = new Map<string, number>();
    for (const r of rows.filter((x) => x.label === label)) per.set(r.eventId, (per.get(r.eventId) ?? 0) + 1);
    for (const [ev, n] of per) assert.ok(n <= (rows === kal.rows && label === "clean" ? 2 : 3), `${label} event ${ev} has ${n}`);
  }
  const disputedEvents = new Set(poly.rows.filter((r) => r.label === "disputed").map((r) => r.eventId));
  for (const r of poly.rows.filter((x) => x.label === "clean")) assert.ok(!disputedEvents.has(r.eventId), `${r.id}: control from a disputed event`);
  const kalCaseSeries = new Set(kal.rows.filter((r) => r.label === "disputed").map((r) => r.eventId));
  for (const r of kal.rows.filter((x) => x.label === "clean")) assert.ok(!kalCaseSeries.has(r.eventId) && (r.result === "yes" || r.result === "no") && r.rulesText.length >= 120, r.id);
});

test("controls were matched on end-date month: 3 per kept positive, or the shortfall is recorded", () => {
  const month = (d: string) => d.slice(0, 7);
  const pos = new Map<string, number>(), ctl = new Map<string, number>();
  for (const r of poly.rows) { const m = month(r.endDate); (r.label === "disputed" ? pos : ctl).set(m, ((r.label === "disputed" ? pos : ctl).get(m) ?? 0) + 1); }
  let short = 0;
  for (const [m, n] of pos) { assert.ok((ctl.get(m) ?? 0) <= 3 * n, m); short += 3 * n - (ctl.get(m) ?? 0); }
  const recorded = Object.entries(manifest.drops as Record<string, number>).filter(([k]) => /short by/.test(k)).reduce((a, [, v]) => a + v, 0);
  assert.equal(short, recorded, "an unmatched shortfall was not recorded in the manifest");
});

test("every market appears once (a duplicate row double-counts a market and breaks event caps)", () => {
  const ids = all.map((r) => `${r.venue}:${r.id}`);
  assert.equal(new Set(ids).size, ids.length, "duplicate market rows in the validation set");
  assert.equal(manifest.population.duplicateRawRowsRemoved, manifest.population.rawRows - manifest.population.distinctMarkets);
  assert.ok(manifest.population.duplicateRawRowsRemoved > 0, "the dedup step ran");
});
