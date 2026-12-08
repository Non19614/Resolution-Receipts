import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { Keypair, PublicKey } from "@solana/web3.js";
import { createReceiptHandler, type DecodedChainAccounts, type ReceiptApiResponse } from "../api/receipt";
import { SOL_USD_FEED_ID } from "../src/constants";
import { buildEmbedViewModel, renderEmbedCardHtml } from "../src/embed";
import { authorityPda } from "../src/pdas";
import { rulesHash, sourcesHash, type PriceRuleParams } from "../src/rules";
import { buildBuyTicket } from "../src/ticket";

const T0 = 1_796_600_000;
const POW48 = 2n ** 48n;

function writeI128LE(buf: Buffer, offset: number, v: bigint) {
  const mask64 = (1n << 64n) - 1n;
  buf.writeBigUInt64LE(v & mask64, offset);
  buf.writeBigInt64LE(v >> 64n, offset + 8);
}

function makeOpenMockAccounts(): { rule: PriceRuleParams; decoded: DecodedChainAccounts; lEff: number; rx: number; ry: number } {
  const rule: PriceRuleParams = {
    feedId: SOL_USD_FEED_ID,
    feedName: "SOL/USD",
    strike: 5510n,
    strikeExpo: -2,
    endTs: T0 + 10_000,
    windowSecs: 300,
    maxConfBps: 100,
  };
  const pmMarket = Keypair.generate().publicKey;
  const creator = Keypair.generate().publicKey;
  const rh = rulesHash(rule, 2);
  const sh = sourcesHash(rule, 2);

  const recordBuf = Buffer.alloc(296);
  creator.toBuffer().copy(recordBuf, 8);
  pmMarket.toBuffer().copy(recordBuf, 40);
  recordBuf.writeBigUInt64LE(77n, 72);
  Buffer.from(rh).copy(recordBuf, 80);
  Buffer.from(sh).copy(recordBuf, 112);
  Buffer.from(rule.feedId, "hex").copy(recordBuf, 144);
  recordBuf.writeBigInt64LE(rule.strike, 176);
  recordBuf.writeInt32LE(rule.strikeExpo, 184);
  recordBuf.writeBigInt64LE(BigInt(rule.endTs), 188);
  recordBuf.writeUInt32LE(rule.windowSecs, 196);
  recordBuf.writeUInt16LE(rule.maxConfBps, 200);
  recordBuf.writeBigInt64LE(BigInt(T0), 202);
  recordBuf.writeBigUInt64LE(530_000_000n, 210);
  recordBuf.writeUInt8(0, 218); // open

  const evidenceBuf = Buffer.alloc(114);
  pmMarket.toBuffer().copy(evidenceBuf, 8);

  // Balanced 50/50 pool: L_eff = 25_000_000 (25 mUSDC depth), remaining = 10_000s => sqrt = 100 => lZero = 250_000
  const lZeroNum = 250_000;
  const lEff = lZeroNum * 100; // 25_000_000
  const rBalanced = Math.round(lEff / Math.sqrt(2 * Math.PI)); // ~9_973_557
  const pmBuf = Buffer.alloc(443);
  authorityPda().toBuffer().copy(pmBuf, 8);
  pmBuf.writeBigInt64LE(BigInt(T0), 176);
  pmBuf.writeBigInt64LE(BigInt(rule.endTs), 184);
  writeI128LE(pmBuf, 192, BigInt(lZeroNum) * POW48);
  writeI128LE(pmBuf, 208, BigInt(rBalanced) * POW48);
  writeI128LE(pmBuf, 224, BigInt(rBalanced) * POW48);
  pmBuf.writeBigInt64LE(BigInt(T0), 240);
  pmBuf.writeUInt8(0, 312); // unresolved
  pmBuf.writeUInt8(0, 313);

  return {
    rule,
    lEff,
    rx: rBalanced,
    ry: rBalanced,
    decoded: {
      market: pmMarket.toBase58(),
      recordBuf,
      evidenceBuf,
      pmBuf,
      upgradeAuthority: null,
    },
  };
}

function mockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 0;
  let body: unknown = undefined;
  return {
    headers,
    get statusCode() { return statusCode; },
    get body() { return body; },
    setHeader(k: string, v: string) { headers[k.toLowerCase()] = v; },
    status(code: number) { statusCode = code; return this; },
    json(data: unknown) { body = data; return this; },
    end() { return this; },
  };
}

test("GET /api/receipt/<market> live ticket math matches src/ticket.ts buildBuyTicket()", async () => {
  const { rule, decoded, lEff, rx, ry } = makeOpenMockAccounts();
  const handler = createReceiptHandler({
    fetchAccounts: async () => decoded,
    nowSecs: () => T0,
  });
  const res = mockRes();
  await handler({ method: "GET", query: { market: decoded.market, amount: "2" }, url: `/api/receipt/${decoded.market}?amount=2` }, res);

  assert.equal(res.statusCode, 200);
  const apiJson = res.body as ReceiptApiResponse;
  assert.equal(apiJson.verified, true);
  assert.ok(apiJson.ticket.yes);
  assert.ok(apiJson.ticket.no);
  assert.ok(Math.abs((apiJson.ticket.yesPrice ?? 0) - 0.5) < 0.002);

  const expectedYes = buildBuyTicket(rule, { remaining: 10_000, lEff, reserveYes: rx, reserveNo: ry }, "yes", 2);
  const expectedNo = buildBuyTicket(rule, { remaining: 10_000, lEff, reserveYes: rx, reserveNo: ry }, "no", 2);
  assert.equal(apiJson.ticket.yes, expectedYes?.sentence);
  assert.equal(apiJson.ticket.no, expectedNo?.sentence);
});

test("<rt-market> embed view model shows live ticket sentence and verified badge only when all checks pass", async () => {
  const { decoded } = makeOpenMockAccounts();
  const handler = createReceiptHandler({ fetchAccounts: async () => decoded, nowSecs: () => T0 });
  const res = mockRes();
  await handler({ method: "GET", query: { market: decoded.market }, url: `/api/receipt/${decoded.market}` }, res);
  const apiJson = res.body as ReceiptApiResponse;

  const vm = buildEmbedViewModel(apiJson);
  assert.equal(vm.status, "verified");
  assert.match(vm.badgeText, /^VERIFIED · \d+\/\d+ CHECKS$/);
  assert.match(vm.primarySentence, /^Costs 2\.00 mUSDC\. Pays \d+\.\d{2} mUSDC if SOL\/USD is above \$55\.10/);
  assert.ok(vm.secondarySentence?.includes("at or below $55.10"));
  const html = renderEmbedCardHtml(vm);
  assert.ok(html.includes('data-status="verified"'));
  assert.ok(html.includes("badge ok"));

  // Corrupt one check -> badge MUST flip to mismatch
  const badJson: ReceiptApiResponse = {
    ...apiJson,
    verified: false,
    failing: ["authority-pda"],
    checks: apiJson.checks.map((c, i) => (i === 0 ? { ...c, ok: false } : c)),
  };
  const badVm = buildEmbedViewModel(badJson);
  assert.equal(badVm.status, "mismatch");
  assert.match(badVm.badgeText, /^MISMATCH/);
  const badHtml = renderEmbedCardHtml(badVm);
  assert.ok(badHtml.includes('data-status="mismatch"'));
  assert.ok(badHtml.includes("badge bad"));
});

test("web/public/embed.js registers <rt-market> custom element with Shadow DOM and zero external imports", () => {
  const src = fs.readFileSync(path.resolve(__dirname, "../web/public/embed.js"), "utf8");
  assert.ok(src.includes('customElements.define("rt-market"'));
  assert.ok(src.includes("attachShadow"));
  assert.ok(src.includes("/api/receipt/"));
  assert.ok(!/from\s+["']/.test(src), "embed.js must stay zero-dependency");
  // Ensure strict badge gating is present in embed.js too
  assert.ok(src.includes("data.verified === true"));
});
