import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PublicKey } from "@solana/web3.js";
import { canonicalJson, sha256Hex } from "../src/hash";
import { decodePriceUpdate } from "../src/pyth";
import { evaluateRule, rulesHash, rulesText, rulesTextV1, sourcesDoc, sourcesHash, strikeString, type PriceRuleParams } from "../src/rules";
import { PYTH_RECEIVER_ID, SOL_USD_FEED_ID } from "../src/config";
import { PYTH_FEEDS, feedById, feedByName } from "../src/constants";
import { accruedReserves, estimateSellOutput, pmYesPrice } from "../src/tx";
import { checkSettlement } from "../src/settle";
import { rescoreSnapshot } from "../src/cli/rescore";
import type { MarketDoc, ScoreSnapshot } from "../src/store";

const rule: PriceRuleParams = { feedId: SOL_USD_FEED_ID, feedName: "SOL/USD", strike: 5529n, strikeExpo: -2, endTs: 1_796_484_660, windowSecs: 120, maxConfBps: 100 };

test("canonical JSON ignores key order and undefined", () => {
  assert.equal(canonicalJson({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: undefined } }), '{"a":{"d":[1,{"x":1,"y":2}]},"b":1}');
});

test("rules and sources hashes are stable for the same parameters, and differ per version", () => {
  assert.equal(rulesHash(rule).toString("hex"), sha256Hex(rulesText(rule)));
  assert.equal(rulesHash({ ...rule }).toString("hex"), rulesHash(rule).toString("hex"));
  assert.notEqual(rulesHash({ ...rule, strike: 5530n }).toString("hex"), rulesHash(rule).toString("hex"));
  assert.notEqual(sourcesHash({ ...rule, feedId: "00".repeat(32) }).toString("hex"), sourcesHash(rule).toString("hex"));
  assert.notEqual(rulesHash(rule, 1).toString("hex"), rulesHash(rule, 2).toString("hex"));
  assert.match(rulesText(rule, 2), /earliest publish_time wins/);
  assert.match(rulesText(rule, 1), /The first such update submitted/);
});

test("every market created before M2 still matches its committed rules hash under the frozen v1 text", () => {
  const dir = path.join(__dirname, "../docs/markets");
  let legacy = 0, current = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as MarketDoc;
    const r: PriceRuleParams = { ...d.rule, strike: BigInt(d.rule.strike) };
    const v = d.rulesVersion ?? 1;
    assert.equal(sha256Hex(rulesText(r, v)), d.rulesHash, `${f}: rules text v${v} does not hash to the committed value`);
    assert.equal(sha256Hex(canonicalJson(sourcesDoc(r, v))), d.sourcesHash, `${f}: sources v${v}`);
    v === 1 ? legacy++ : current++;
  }
  assert.equal(legacy, 7, "the seven markets created before M2 (their rules text is frozen v1)");
  assert.ok(current >= 4, `expected the M2 markets, found ${current}`);
  assert.equal(rulesTextV1(rule), rulesText(rule, 1));
});

test("strike formatting", () => {
  assert.equal(strikeString(5529n, -2), "55.29");
  assert.equal(strikeString(5n, -2), "0.05");
  assert.equal(strikeString(55n, 0), "55");
});

test("TS rule mirror matches the program's cases", () => {
  const px = (price: bigint, conf: bigint, t: number) => ({ feedId: SOL_USD_FEED_ID, price, conf, expo: -8, publishTime: t });
  assert.deepEqual(evaluateRule(rule, px(5_529_000_001n, 1n, rule.endTs)), { ok: true, yes: true });
  assert.deepEqual(evaluateRule(rule, px(5_529_000_000n, 1n, rule.endTs)), { ok: true, yes: false });
  assert.deepEqual(evaluateRule(rule, px(6_000_000_000n, 1n, rule.endTs - 1)), { ok: false, reason: "before window" });
  assert.deepEqual(evaluateRule(rule, px(6_000_000_000n, 1n, rule.endTs + 121)), { ok: false, reason: "after window" });
  assert.deepEqual(evaluateRule(rule, px(6_000_000_000n, 60_000_001n, rule.endTs)), { ok: false, reason: "confidence too wide" });
  assert.deepEqual(evaluateRule(rule, { ...px(6_000_000_000n, 1n, rule.endTs), feedId: "00".repeat(32) }), { ok: false, reason: "wrong feed" });
});

test("Pyth decoder reads a fully verified update and refuses partial ones", () => {
  const body = (level: number[]) => {
    const b = Buffer.alloc(8 + 32 + level.length + 32 + 8 * 2 + 4 + 8 * 5);
    Buffer.from([34, 241, 35, 99, 157, 126, 244, 205]).copy(b, 0);
    let o = 40;
    for (const l of level) b[o++] = l;
    Buffer.from(SOL_USD_FEED_ID, "hex").copy(b, o);
    o += 32;
    b.writeBigInt64LE(5_456_747_209n, o);
    b.writeBigUInt64LE(4_159_148n, o + 8);
    b.writeInt32LE(-8, o + 16);
    b.writeBigInt64LE(1_796_483_615n, o + 20);
    b.writeBigUInt64LE(42n, o + 52);
    return b;
  };
  const px = decodePriceUpdate(body([1]));
  assert.equal(px.feedId, SOL_USD_FEED_ID);
  assert.equal(px.price, 5_456_747_209n);
  assert.equal(px.publishTime, 1_796_483_615);
  assert.equal(px.postedSlot, 42n);
  assert.throws(() => decodePriceUpdate(body([0, 3])), /not fully verified/);
});

test("Pyth receiver constant", () => {
  assert.ok(PYTH_RECEIVER_ID.equals(new PublicKey("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ")));
});

test("every published snapshot, of every method version, recomputes to its stored score, twice, offline", () => {
  const root = path.join(__dirname, "../docs/results/scores");
  let n = 0;
  for (const d of fs.readdirSync(root)) for (const f of fs.readdirSync(path.join(root, d))) {
    const snap = JSON.parse(fs.readFileSync(path.join(root, d, f), "utf8")) as ScoreSnapshot;
    const r = rescoreSnapshot(snap);
    assert.ok(r.hashOk && r.sameTwice && r.matchesStored, `${d}/${f}`);
    n++;
  }
  assert.ok(n >= 12, `${n} snapshots`);
});

test("settlement check flags a wrong outcome anywhere it could appear", () => {
  const ruleSaysNo = { ok: true as const, yes: false };
  assert.equal(checkSettlement({ recordOutcome: 2, pmResolved: true, pmWinningSide: 2, recomputed: ruleSaysNo }).match, true);
  const pmWrong = checkSettlement({ recordOutcome: 2, pmResolved: true, pmWinningSide: 1, recomputed: ruleSaysNo });
  assert.equal(pmWrong.match, false);
  assert.match(pmWrong.problems.join(), /pm-AMM paid YES, rule says NO/);
  const recordWrong = checkSettlement({ recordOutcome: 1, pmResolved: true, pmWinningSide: 2, recomputed: ruleSaysNo });
  assert.match(recordWrong.problems.join(), /record says YES, rule says NO/);
  const badEvidence = checkSettlement({ recordOutcome: 2, pmResolved: true, pmWinningSide: 2, recomputed: { ok: false, reason: "after window" } });
  assert.equal(badEvidence.match, false);
  assert.equal(checkSettlement({ recordOutcome: 0, pmResolved: false, pmWinningSide: 0, recomputed: ruleSaysNo }).match, false);
});

test("PYTH_FEEDS registry resolves all configured feeds by id and name", () => {
  assert.equal(PYTH_FEEDS.length, 6);
  for (const f of PYTH_FEEDS) {
    assert.equal(f.id.length, 64, `${f.name} feed id must be 32 bytes hex`);
    assert.equal(feedById(f.id)?.name, f.name);
    assert.equal(feedById(`0x${f.id.toUpperCase()}`)?.name, f.name);
    assert.equal(feedByName(f.name.toLowerCase())?.id, f.id);
  }
  assert.equal(feedById("00".repeat(32)), undefined);
});

test("accruedReserves scales dynamic pm-AMM reserves by sqrt(remaining / prevRemaining)", () => {
  const toI80F48 = (n: number) => ({ toString: () => (BigInt(n) << 48n).toString() });
  const m = {
    endTs: { toString: () => "1100" },
    lastAccrualTs: { toString: () => "1000" },
    lZero: toI80F48(2),
    reserveYes: toI80F48(100),
    reserveNo: toI80F48(100),
  };
  // At t=1075, remaining=25 vs prevRemaining=100 => ratio = sqrt(25/100) = 0.5
  const r = accruedReserves(m, 1075);
  assert.equal(r.remaining, 25);
  assert.ok(Math.abs(r.reserveYes - 50) < 1e-9);
  assert.ok(Math.abs(r.reserveNo - 50) < 1e-9);
  assert.ok(Math.abs(r.lEff - 10) < 1e-9);
  // After expiry, reserves decay to 0
  const exp = accruedReserves(m, 1200);
  assert.equal(exp.remaining, 0);
  assert.equal(exp.reserveYes, 0);
  assert.equal(exp.lEff, 0);
});

test("estimateSellOutput is symmetric at 50/50 reserves and respects 2% fee & non-negative bounds", () => {
  // At 50/50 (x = y = L * phi(0)), selling S YES or S NO must give identical USDC output < 0.5 * S * 0.98
  const L = 25;
  const r0 = L * (1 / Math.sqrt(2 * Math.PI));
  const yesOut = estimateSellOutput(r0, r0, L, 4, "yes").output;
  const noOut = estimateSellOutput(r0, r0, L, 4, "no").output;
  assert.ok(yesOut > 0 && yesOut < 4 * 0.5 * 0.98, `expected positive concave output, got ${yesOut}`);
  assert.ok(Math.abs(yesOut - noOut) < 1e-12, `symmetry mismatch: ${yesOut} vs ${noOut}`);
  assert.equal(estimateSellOutput(r0, r0, 0, 4, "yes").output, 0);
  assert.equal(estimateSellOutput(r0, r0, L, 0, "no").output, 0);
});

test("pmYesPrice reads snake_case decoded pm-AMM accounts and returns null after expiry", () => {
  const toI80F48 = (n: number) => ({ toString: () => (BigInt(Math.round(n * 1e6)) << 48n).toString() });
  const raw = {
    end_ts: { toString: () => "1100" },
    last_accrual_ts: { toString: () => "1000" },
    l_zero: toI80F48(2),
    reserve_yes: toI80F48(10),
    reserve_no: toI80F48(10),
  };
  const p = pmYesPrice(raw, 1050);
  assert.ok(p !== null && Math.abs(p - 0.5) < 1e-6, `expected ~0.50 at symmetric reserves, got ${p}`);
  assert.equal(pmYesPrice(raw, 1100), null);
  assert.equal(pmYesPrice(null, 1050), null);
});
