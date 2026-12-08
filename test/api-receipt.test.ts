import assert from "node:assert/strict";
import test from "node:test";
import { BN } from "@anchor-lang/core";
import { Keypair, PublicKey } from "@solana/web3.js";
import { createReceiptHandler, type DecodedChainAccounts, type ReceiptApiResponse } from "../api/receipt";
import previewHandler from "../api/preview";
import keepersConfig from "../config/keepers.json";
import { PYTH_FEEDS, SOL_USD_FEED_ID } from "../src/constants";
import { authorityPda } from "../src/pdas";
import { programInstructions, type RtMarket } from "../src/read";
import { buildReceipt } from "../src/receipt";
import { rulesHash, sourcesHash, type PriceRuleParams } from "../src/rules";

const T0 = 1_796_600_000;
const RULE: PriceRuleParams = {
  feedId: SOL_USD_FEED_ID,
  feedName: "SOL/USD",
  strike: 6179n,
  strikeExpo: -2,
  endTs: T0 + 600,
  windowSecs: 300,
  maxConfBps: 100,
};

function encodeMockAccounts(overrides: { outcome?: number; pmWinningSide?: number; settlePrice?: bigint } = {}): {
  rtMarket: RtMarket;
  decoded: DecodedChainAccounts;
} {
  const pmMarket = Keypair.generate().publicKey;
  const creator = Keypair.generate().publicKey;
  const keeper = new PublicKey("HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6");
  const outcome = overrides.outcome ?? 1;
  const pmWinningSide = overrides.pmWinningSide ?? outcome;
  const settlePrice = overrides.settlePrice ?? 6250_000000n;
  const rh = rulesHash(RULE, 2);
  const sh = sourcesHash(RULE, 2);

  // Encode exact Borsh Record (296 bytes)
  const recordBuf = Buffer.alloc(296);
  creator.toBuffer().copy(recordBuf, 8);
  pmMarket.toBuffer().copy(recordBuf, 40);
  recordBuf.writeBigUInt64LE(42n, 72);
  Buffer.from(rh).copy(recordBuf, 80);
  Buffer.from(sh).copy(recordBuf, 112);
  Buffer.from(RULE.feedId, "hex").copy(recordBuf, 144);
  recordBuf.writeBigInt64LE(RULE.strike, 176);
  recordBuf.writeInt32LE(RULE.strikeExpo, 184);
  recordBuf.writeBigInt64LE(BigInt(RULE.endTs), 188);
  recordBuf.writeUInt32LE(RULE.windowSecs, 196);
  recordBuf.writeUInt16LE(RULE.maxConfBps, 200);
  recordBuf.writeBigInt64LE(BigInt(T0), 202);
  recordBuf.writeBigUInt64LE(530_000_000n, 210);
  recordBuf.writeUInt8(outcome, 218);
  recordBuf.writeBigInt64LE(settlePrice, 219);
  recordBuf.writeBigUInt64LE(5_000000n, 227);
  recordBuf.writeInt32LE(-8, 235);
  recordBuf.writeBigInt64LE(BigInt(RULE.endTs + 12), 239);
  recordBuf.writeBigUInt64LE(530_001_000n, 247);
  recordBuf.writeBigUInt64LE(530_001_500n, 255);
  keeper.toBuffer().copy(recordBuf, 263);
  recordBuf.writeUInt8(255, 295);

  // Encode exact Borsh Evidence (114 bytes)
  const evidenceBuf = Buffer.alloc(114);
  pmMarket.toBuffer().copy(evidenceBuf, 8);
  evidenceBuf.writeBigInt64LE(BigInt(RULE.endTs + 12), 40);
  evidenceBuf.writeBigInt64LE(settlePrice, 48);
  evidenceBuf.writeBigUInt64LE(5_000000n, 56);
  evidenceBuf.writeInt32LE(-8, 64);
  evidenceBuf.writeBigUInt64LE(530_001_000n, 68);
  evidenceBuf.writeUInt8(1, 76);
  keeper.toBuffer().copy(evidenceBuf, 77);
  evidenceBuf.writeUInt32LE(1, 109);
  evidenceBuf.writeUInt8(255, 113);

  // Encode exact Borsh pm_amm::Market (429 bytes)
  const pmBuf = Buffer.alloc(429);
  authorityPda().toBuffer().copy(pmBuf, 8);
  pmBuf.writeBigInt64LE(BigInt(RULE.endTs), 184);
  pmBuf.writeUInt8(outcome === 1 || outcome === 2 ? 1 : 0, 312);
  pmBuf.writeUInt8(pmWinningSide, 313);

  const rtMarket: RtMarket = {
    pmMarket,
    record: {
      creator,
      pmMarket,
      marketId: new BN(42),
      rulesHash: [...rh],
      sourcesHash: [...sh],
      feedId: [...Buffer.from(RULE.feedId, "hex")],
      strike: new BN(RULE.strike.toString()),
      strikeExpo: RULE.strikeExpo,
      endTs: new BN(RULE.endTs),
      windowSecs: RULE.windowSecs,
      maxConfBps: RULE.maxConfBps,
      committedTs: new BN(T0),
      committedSlot: new BN(530_000_000),
      outcome,
      settlePrice: new BN(settlePrice.toString()),
      settleConf: new BN(5_000000),
      settleExpo: -8,
      settlePublishTime: new BN(RULE.endTs + 12),
      settlePostedSlot: new BN(530_001_000),
      settleSlot: new BN(530_001_500),
      settler: keeper,
    },
    evidence: {
      pmMarket,
      bestPublishTime: new BN(RULE.endTs + 12),
      price: new BN(settlePrice.toString()),
      conf: new BN(5_000000),
      expo: -8,
      postedSlot: new BN(530_001_000),
      yes: true,
      submitter: keeper,
      submissions: 1,
    },
    pm: {
      authority: authorityPda(),
      endTs: RULE.endTs,
      resolved: outcome === 1 || outcome === 2,
      winningSide: pmWinningSide,
      initialPriceBps: 5000,
      name: "SOL/USD > $61.79",
      raw: {},
    },
  };

  return {
    rtMarket,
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
    send(data: unknown) { body = data; return this; },
    end() { return this; },
  };
}

test("GET /api/receipt/<market> matches buildReceipt() check-for-check on a settled market", async () => {
  const { rtMarket, decoded } = encodeMockAccounts();
  const addr = decoded.market;
  const now = RULE.endTs + 500;
  const handler = createReceiptHandler({
    fetchAccounts: async (m) => (m === addr ? decoded : null),
    nowSecs: () => now,
  });

  const res = mockRes();
  await handler({ method: "GET", query: { market: addr }, url: `/api/receipt/${addr}` }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["access-control-allow-origin"], "*");
  assert.match(res.headers["content-type"], /application\/json/);

  const json = res.body as ReceiptApiResponse;
  const independent = buildReceipt(rtMarket, {
    now,
    upgradeAuthority: null,
    keepers: keepersConfig.keepers,
    builder: keepersConfig.builder,
    instructions: programInstructions(),
  });

  assert.equal(json.schema, "resolution-receipt/v1");
  assert.equal(json.verified, true);
  assert.equal(json.upgradeAuthority, null);
  assert.equal(json.phase, independent.phase);
  assert.equal(json.settled?.outcome, independent.settled?.outcome);
  assert.deepEqual(
    json.checks.map((c) => ({ id: c.id, ok: c.ok })),
    independent.checks.map((c) => ({ id: c.id, ok: c.ok })),
  );
  assert.equal(json.checks.length, 8);
  assert.equal(json.urls.api, `https://resolution-trust.vercel.app/api/receipt/${addr}`);
});

test("GET /api/receipt/<market> flags mismatches with verified=false and failing=['outcome-recomputed']", async () => {
  const { decoded } = encodeMockAccounts({ outcome: 2, pmWinningSide: 2, settlePrice: 6250_000000n });
  const addr = decoded.market;
  const handler = createReceiptHandler({
    fetchAccounts: async () => decoded,
    nowSecs: () => RULE.endTs + 500,
  });

  const res = mockRes();
  await handler({ method: "GET", query: { market: addr }, url: `/api/receipt/${addr}` }, res);

  assert.equal(res.statusCode, 200);
  const json = res.body as ReceiptApiResponse;
  assert.equal(json.verified, false);
  assert.ok(json.failing.includes("outcome-recomputed"));
});

test("GET /api/receipt/<market> returns 400 for invalid address, 404 for unknown market, 204 for OPTIONS", async () => {
  const handler = createReceiptHandler({
    fetchAccounts: async () => null,
    nowSecs: () => T0,
  });

  const optRes = mockRes();
  await handler({ method: "OPTIONS", query: {}, url: "/api/receipt/foo" }, optRes);
  assert.equal(optRes.statusCode, 204);

  const badRes = mockRes();
  await handler({ method: "GET", query: { market: "not-a-pubkey!" }, url: "/api/receipt/not-a-pubkey!" }, badRes);
  assert.equal(badRes.statusCode, 400);

  const validMissing = Keypair.generate().publicKey.toBase58();
  const missingRes = mockRes();
  await handler({ method: "GET", query: { market: validMissing }, url: `/api/receipt/${validMissing}` }, missingRes);
  assert.equal(missingRes.statusCode, 404);
});

test("api/preview emits complete Open Graph, Twitter Card, and Discord theme-color tags", async () => {
  const res = mockRes();
  await previewHandler({ method: "GET", query: { kind: "receipt", addr: "" } }, res);
  assert.equal(res.statusCode, 200);
  const html = String(res.body);
  for (const tag of [
    'property="og:type"',
    'property="og:site_name"',
    'property="og:title"',
    'property="og:description"',
    'property="og:image"',
    'property="og:image:width" content="1200"',
    'property="og:image:height" content="630"',
    'name="twitter:card" content="summary_large_image"',
    'name="theme-color" content="#0f5c52"',
  ]) {
    assert.ok(html.includes(tag), `missing meta tag: ${tag}`);
  }
});

test("GET /api/receipt/<market> matches sources-hash for every configured PYTH_FEEDS entry (including XAU/USD)", async () => {
  for (const feed of PYTH_FEEDS) {
    const rule: PriceRuleParams = {
      feedId: feed.id,
      feedName: feed.name,
      strike: 377570n,
      strikeExpo: feed.strikeExpo,
      endTs: T0 + 600,
      windowSecs: 300,
      maxConfBps: 100,
    };
    const rh = rulesHash(rule, 2);
    const sh = sourcesHash(rule, 2);
    const pmMarket = Keypair.generate().publicKey;
    const creator = Keypair.generate().publicKey;
    const keeper = new PublicKey("HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6");

    const recordBuf = Buffer.alloc(296);
    creator.toBuffer().copy(recordBuf, 8);
    pmMarket.toBuffer().copy(recordBuf, 40);
    recordBuf.writeBigUInt64LE(99n, 72);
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
    recordBuf.writeUInt8(1, 218);
    recordBuf.writeBigInt64LE(377862500000n, 219);
    recordBuf.writeBigUInt64LE(1000n, 227);
    recordBuf.writeInt32LE(-8, 235);
    recordBuf.writeBigInt64LE(BigInt(rule.endTs + 17), 239);
    recordBuf.writeBigUInt64LE(530_001_000n, 247);
    recordBuf.writeBigUInt64LE(530_001_500n, 255);
    keeper.toBuffer().copy(recordBuf, 263);
    recordBuf.writeUInt8(255, 295);

    const evidenceBuf = Buffer.alloc(114);
    pmMarket.toBuffer().copy(evidenceBuf, 8);
    evidenceBuf.writeBigInt64LE(BigInt(rule.endTs + 17), 40);
    evidenceBuf.writeBigInt64LE(377862500000n, 48);
    evidenceBuf.writeBigUInt64LE(1000n, 56);
    evidenceBuf.writeInt32LE(-8, 64);
    evidenceBuf.writeBigUInt64LE(530_001_000n, 68);
    evidenceBuf.writeUInt8(1, 76);
    keeper.toBuffer().copy(evidenceBuf, 77);
    evidenceBuf.writeUInt32LE(1, 109);
    evidenceBuf.writeUInt8(255, 113);

    const pmBuf = Buffer.alloc(429);
    authorityPda().toBuffer().copy(pmBuf, 8);
    pmBuf.writeBigInt64LE(BigInt(rule.endTs), 184);
    pmBuf.writeUInt8(1, 312);
    pmBuf.writeUInt8(1, 313);

    const addr = pmMarket.toBase58();
    const handler = createReceiptHandler({
      fetchAccounts: async () => ({ market: addr, recordBuf, evidenceBuf, pmBuf, upgradeAuthority: null }),
      nowSecs: () => rule.endTs + 500,
    });
    const res = mockRes();
    await handler({ method: "GET", query: { market: addr }, url: `/api/receipt/${addr}` }, res);
    const json = res.body as ReceiptApiResponse;
    assert.equal(json.verified, true, `${feed.name} failed checks: ${json.failing.join(", ")}`);
  }
});
