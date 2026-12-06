/**
 * The receipt and the live counters are computed by one pure function from on-chain data. These tests feed it fabricated accounts and check
 * that it passes honest markets, FAILS dishonest ones, and counts correctly.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { BN } from "@anchor-lang/core";
import { Keypair, PublicKey } from "@solana/web3.js";
import { PYTH_FEEDS, SOL_USD_FEED_ID } from "../src/constants";
import { authorityPda } from "../src/pdas";
import type { RtMarket } from "../src/read";
import { buildReceipt, type ReceiptContext } from "../src/receipt";
import { rulesHash, sourcesHash, type PriceRuleParams } from "../src/rules";
import { computeStats } from "../src/stats";

const rule: PriceRuleParams = { feedId: SOL_USD_FEED_ID, feedName: "SOL/USD", strike: 5500n, strikeExpo: -2, endTs: 1_000_000, windowSecs: 120, maxConfBps: 100 };
const keeper = Keypair.generate().publicKey, builder = Keypair.generate().publicKey, other = Keypair.generate().publicKey;
const ctx = (now: number): ReceiptContext => ({ now, upgradeAuthority: builder.toBase58(), keepers: [{ pubkey: keeper.toBase58(), label: "keeper" }], builder: { pubkey: builder.toBase58(), label: "builder" }, instructions: ["anchor_score", "create_market", "finalize", "resolve", "submit_evidence"] });
const bytes = (b: Buffer) => Array.from(b);

function market(o: { flow?: "v2" | "v1"; outcome?: 0 | 1 | 2 | 3; pmSide?: 0 | 1 | 2; pmResolved?: boolean; price?: bigint; publish?: number; settler?: PublicKey; rulesHashTamper?: boolean; pmAuthority?: PublicKey; best?: number; evidence?: boolean } = {}): RtMarket {
  const v = o.flow === "v1" ? 1 : 2;
  const outcome = o.outcome ?? 0;
  const publish = o.publish ?? rule.endTs + 30;
  const isSettled = outcome === 1 || outcome === 2;
  return {
    pmMarket: Keypair.generate().publicKey,
    record: {
      creator: other, pmMarket: other, marketId: new BN(1),
      rulesHash: bytes(o.rulesHashTamper ? Buffer.alloc(32, 9) : rulesHash(rule, v as 1 | 2)), sourcesHash: bytes(sourcesHash(rule, v as 1 | 2)), feedId: bytes(Buffer.from(SOL_USD_FEED_ID, "hex")),
      strike: new BN(rule.strike.toString()), strikeExpo: rule.strikeExpo, endTs: new BN(rule.endTs), windowSecs: rule.windowSecs, maxConfBps: rule.maxConfBps,
      committedTs: new BN(rule.endTs - 400), committedSlot: new BN(123), outcome,
      settlePrice: new BN((o.price ?? 5_600_000_000n).toString()), settleConf: new BN(1_000_000), settleExpo: -8, settlePublishTime: new BN(publish), settlePostedSlot: new BN(1), settleSlot: new BN(2), settler: o.settler ?? keeper,
    } as never,
    evidence: o.flow === "v1" ? null : ({ pmMarket: other, bestPublishTime: new BN(o.best ?? (isSettled ? publish : 0)), price: new BN(0), conf: new BN(0), expo: -8, postedSlot: new BN(0), yes: true, submitter: keeper, submissions: isSettled ? 1 : 0 } as never),
    pm: { authority: o.pmAuthority ?? authorityPda(), endTs: rule.endTs, resolved: o.pmResolved ?? isSettled, winningSide: o.pmSide ?? (isSettled ? outcome : 0), initialPriceBps: 5000, name: "SOL/USD test", raw: {} },
  };
}

test("an honest settled market passes every check and is attributed to the keeper", () => {
  const r = buildReceipt(market({ outcome: 1 }), ctx(rule.endTs + 500));
  assert.equal(r.phase, "settled");
  assert.deepEqual(r.failing, []);
  assert.equal(r.settled?.outcome, "YES");
  assert.equal(r.settled?.settlerKind, "keeper");
  assert.ok(r.checks.length >= 7);
  assert.ok(r.facts.every((f) => f.kind === "verified" || f.kind === "stated" || f.kind === "limit"));
  assert.ok(r.facts.some((f) => f.id === "upgrade" && f.kind === "limit"), "an unfrozen upgrade authority is shown as a limit, not hidden");
});

test("a wrong outcome is caught: record says NO but the evidence is above the strike", () => {
  const r = buildReceipt(market({ outcome: 2, price: 5_600_000_000n }), ctx(rule.endTs + 500));
  assert.ok(r.failing.includes("outcome-recomputed"));
});

test("a wrong pm-AMM payout is caught even if the record is right", () => {
  const r = buildReceipt(market({ outcome: 1, pmSide: 2 }), ctx(rule.endTs + 500));
  assert.ok(r.failing.includes("outcome-recomputed"));
});

test("evidence outside the window or on a wide confidence is caught", () => {
  assert.ok(buildReceipt(market({ outcome: 1, publish: rule.endTs + 500 }), ctx(rule.endTs + 900)).failing.includes("evidence-in-window"));
  assert.ok(buildReceipt(market({ outcome: 1, publish: rule.endTs - 1 }), ctx(rule.endTs + 900)).failing.includes("evidence-in-window"));
});

test("a committed hash that does not match the rule rebuilt from the chain is caught", () => {
  assert.ok(buildReceipt(market({ rulesHashTamper: true }), ctx(rule.endTs - 100)).failing.includes("rules-hash"));
});

test("a market whose pm-AMM authority is not the program's PDA fails the no-hand-resolution check", () => {
  assert.ok(buildReceipt(market({ pmAuthority: other }), ctx(rule.endTs - 100)).failing.includes("no-hand-resolution"));
});

test("earliest-wins: the settling update must be the earliest recorded one", () => {
  assert.ok(buildReceipt(market({ outcome: 1, best: rule.endTs + 5 }), ctx(rule.endTs + 500)).failing.includes("earliest-recorded"));
});

test("legacy markets are checked against the frozen v1 rules text", () => {
  const r = buildReceipt(market({ flow: "v1", outcome: 1 }), ctx(rule.endTs + 500));
  assert.equal(r.flow, "legacy");
  assert.deepEqual(r.failing, []);
  assert.ok(r.facts.some((f) => /settler can choose/.test(f.value)));
});

test("phases follow the clock", () => {
  const at = (now: number, o = {}) => buildReceipt(market(o), ctx(now)).phase;
  assert.equal(at(rule.endTs - 10), "before-event");
  assert.equal(at(rule.endTs + 30), "window-open");
  assert.equal(at(rule.endTs + 150, { best: rule.endTs + 30 }), "awaiting-finalize"); // finalization opens at end + window (120) + 60 = end + 180
  assert.equal(at(rule.endTs + 190, { best: rule.endTs + 30 }), "finalizable");
  assert.equal(at(rule.endTs + 400), "stuck", "no evidence after the window");
  assert.match(buildReceipt(market(), ctx(rule.endTs + 400)).phaseText, /void_market/);
  const v = buildReceipt(market({ outcome: 3 }), ctx(rule.endTs + 400));
  assert.equal(v.phase, "voided");
  assert.deepEqual(v.failing, []);
  const badVoid = buildReceipt(market({ outcome: 3, pmResolved: true, pmSide: 1 }), ctx(rule.endTs + 400));
  assert.ok(badVoid.failing.includes("void-verified"));
});

test("the live counters count by who settled, voided, and count mismatches", () => {
  const ms = [market({ outcome: 1, settler: keeper }), market({ outcome: 2, price: 5_000_000_000n, settler: keeper }), market({ outcome: 1, settler: builder }), market({ outcome: 1, settler: other }), market({ outcome: 2, price: 5_600_000_000n, settler: builder }), market({ outcome: 3, settler: keeper }), market({}), market({ flow: "v1" })];
  const { stats } = computeStats(ms, ctx(rule.endTs + 900));
  assert.equal(stats.created, 8);
  assert.equal(stats.settled, 5);
  assert.equal(stats.voided, 1);
  assert.deepEqual([stats.settledByKeeper, stats.settledByBuilder, stats.settledByOther], [2, 2, 1]);
  assert.equal(stats.mismatches, 1, "the market recorded NO although the evidence was above the strike");
  assert.equal(stats.stuck, 2);
  assert.equal(stats.legacy, 1);
  assert.equal(stats.earliestWins, 7);
});

test("multi-asset receipt recomputation works for non-SOL Pyth feeds (e.g. BTC/USD)", () => {
  const btc = PYTH_FEEDS.find((f) => f.name === "BTC/USD")!;
  const btcRule: PriceRuleParams = { feedId: btc.id, feedName: btc.name, strike: 9_500_000n, strikeExpo: -2, endTs: 1_000_000, windowSecs: 300, maxConfBps: 100 };
  const publish = btcRule.endTs + 20;
  const m: RtMarket = {
    pmMarket: Keypair.generate().publicKey,
    record: {
      creator: other, pmMarket: other, marketId: new BN(2),
      rulesHash: bytes(rulesHash(btcRule, 2)), sourcesHash: bytes(sourcesHash(btcRule, 2)), feedId: bytes(Buffer.from(btc.id, "hex")),
      strike: new BN(btcRule.strike.toString()), strikeExpo: btcRule.strikeExpo, endTs: new BN(btcRule.endTs), windowSecs: btcRule.windowSecs, maxConfBps: btcRule.maxConfBps,
      committedTs: new BN(btcRule.endTs - 400), committedSlot: new BN(124), outcome: 1,
      settlePrice: new BN("9600000000000"), settleConf: new BN("100000000"), settleExpo: -8, settlePublishTime: new BN(publish), settlePostedSlot: new BN(1), settleSlot: new BN(2), settler: keeper,
    } as never,
    evidence: { pmMarket: other, bestPublishTime: new BN(publish), price: new BN(0), conf: new BN(0), expo: -8, postedSlot: new BN(0), yes: true, submitter: keeper, submissions: 1 } as never,
    pm: { authority: authorityPda(), endTs: btcRule.endTs, resolved: true, winningSide: 1, initialPriceBps: 5000, name: "BTC/USD > 95000.00", raw: {} },
  };
  const r = buildReceipt(m, ctx(btcRule.endTs + 500));
  assert.equal(r.phase, "settled");
  assert.deepEqual(r.failing, []);
  assert.equal(r.rule.feedName, "BTC/USD");
  assert.equal(r.settled?.outcome, "YES");
});
