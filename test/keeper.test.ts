import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, type KeeperFeed, type KeeperMarket } from "../src/keeper";
import { SOL_USD_FEED_ID } from "../src/config";

const END = 1_000_000, WIN = 120;
const rule = { feedId: SOL_USD_FEED_ID, strike: 5500n, strikeExpo: -2, endTs: END, windowSecs: WIN, maxConfBps: 100 };
const m = (p: Partial<KeeperMarket> = {}): KeeperMarket => ({ evidenceFlow: true, outcome: 0, rule, bestPublishTime: 0, ...p });
const feed = (publishTime: number, p: Partial<KeeperFeed> = {}): KeeperFeed => ({ feedId: SOL_USD_FEED_ID, price: 5_600_000_000n, conf: 1_000_000n, expo: -8, publishTime, ...p });

test("nothing happens before the event, or after the market is resolved", () => {
  assert.equal(decide(END - 1, m(), feed(END - 5)).kind, "wait");
  assert.deepEqual(decide(END + 500, m({ outcome: 2 }), feed(END + 10)), { kind: "done" });
});

test("evidence flow: submits the first valid in-window update, skips later ones, then finalizes", () => {
  assert.deepEqual(decide(END + 36, m(), feed(END + 35)), { kind: "submit", publishTime: END + 35 });
  // recorded already: a later update is not submitted, an earlier one would be
  assert.equal(decide(END + 76, m({ bestPublishTime: END + 35 }), feed(END + 75)).kind, "wait");
  assert.deepEqual(decide(END + 40, m({ bestPublishTime: END + 35 }), feed(END + 30)), { kind: "submit", publishTime: END + 30 });
  // finalizes only once the window and the finalize delay have passed
  assert.equal(decide(END + WIN + 59, m({ bestPublishTime: END + 35 }), feed(END + 200)).kind, "wait");
  assert.deepEqual(decide(END + WIN + 60, m({ bestPublishTime: END + 35 }), feed(END + 200)), { kind: "finalize" });
});

test("evidence flow: refuses to submit invalid evidence", () => {
  assert.equal(decide(END + 10, m(), feed(END - 1)).kind, "wait"); // before the window
  assert.equal(decide(END + 10, m(), feed(END + 10, { feedId: "00".repeat(32) })).kind, "wait"); // wrong feed
  assert.equal(decide(END + 10, m(), feed(END + 10, { conf: 90_000_000n })).kind, "wait"); // confidence too wide
  assert.equal(decide(END + 10, m(), null).kind, "wait"); // no reading
  assert.equal(decide(END + 10, m(), feed(END + WIN + 1)).kind, "wait"); // after the window, still inside the grace period
});

test("evidence flow: waits for void delay, then voids a market that received no in-window evidence", () => {
  assert.equal(decide(END + WIN + 6, m(), feed(END + WIN + 20)).kind, "wait");
  assert.equal(decide(END + WIN + 59, m(), feed(END + WIN + 20)).kind, "wait");
  assert.equal(decide(END + WIN + 60, m(), feed(END + WIN + 20)).kind, "void");
  assert.equal(decide(END + WIN + 6, m({ bestPublishTime: END + 35 }), feed(END + WIN + 20)).kind, "wait");
  assert.deepEqual(decide(END + WIN + 500, m({ outcome: 3 }), feed(END + 10)), { kind: "done" });
});

test("legacy flow: the first valid in-window update resolves, and a missed window voids after delay", () => {
  assert.deepEqual(decide(END + 36, m({ evidenceFlow: false }), feed(END + 35)), { kind: "resolve", publishTime: END + 35 });
  assert.equal(decide(END + 36, m({ evidenceFlow: false }), feed(END + 35, { conf: 90_000_000n })).kind, "wait");
  assert.equal(decide(END + WIN + 6, m({ evidenceFlow: false }), feed(END + WIN + 20)).kind, "wait");
  assert.equal(decide(END + WIN + 60, m({ evidenceFlow: false }), feed(END + WIN + 20)).kind, "void");
});
