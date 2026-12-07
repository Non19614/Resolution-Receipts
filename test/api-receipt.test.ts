import assert from "node:assert/strict";
import test from "node:test";
import { BN } from "@anchor-lang/core";
import { Keypair, PublicKey } from "@solana/web3.js";
import { createReceiptHandler, type ReceiptApiResponse } from "../api/receipt";
import previewHandler from "../api/preview";
import { SOL_USD_FEED_ID } from "../src/constants";
import { authorityPda } from "../src/pdas";
import type { RtMarket } from "../src/read";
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

function makeMarket(overrides: { outcome?: number; pmWinningSide?: number; settlePrice?: bigint } = {}): RtMarket {
  const pmMarket = Keypair.generate().publicKey;
  const creator = Keypair.generate().publicKey;
  const keeper = new PublicKey("HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6");
  const outcome = overrides.outcome ?? 1;
  const pmWinningSide = overrides.pmWinningSide ?? outcome;
  const settlePrice = overrides.settlePrice ?? 6250_000000n;
  return {
    pmMarket,
    record: {
      creator,
      pmMarket,
      marketId: new BN(42),
      rulesHash: [...rulesHash(RULE, 2)],
      sourcesHash: [...sourcesHash(RULE, 2)],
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
}

function mockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 0;
  let body: unknown = undefined;
  let ended = false;
  return {
    headers,
    get statusCode() { return statusCode; },
    get body() { return body; },
    get ended() { return ended; },
    setHeader(k: string, v: string) { headers[k.toLowerCase()] = v; },
    status(code: number) { statusCode = code; return this; },
    json(data: unknown) { body = data; ended = true; return this; },
    send(data: unknown) { body = data; ended = true; return this; },
    end() { ended = true; return this; },
  };
}

test("GET /api/receipt/<market> returns verified recomputed checks JSON for a settled market", async () => {
  const m = makeMarket();
  const addr = m.pmMarket.toBase58();
  const handler = createReceiptHandler({
    readMarket: async (pk) => (pk.equals(m.pmMarket) ? m : null),
    readUpgradeAuthority: async () => ({ authority: null, deploySlot: 530_000_000 }),
    nowSecs: () => RULE.endTs + 500,
  });

  const res = mockRes();
  await handler({ method: "GET", query: { market: addr }, url: `/api/receipt/${addr}` }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["access-control-allow-origin"], "*");
  assert.match(res.headers["content-type"], /application\/json/);

  const json = res.body as ReceiptApiResponse;
  assert.equal(json.schema, "resolution-receipt/v1");
  assert.equal(json.verified, true);
  assert.equal(json.upgradeAuthority, null);
  assert.equal(json.market, addr);
  assert.equal(json.phase, "settled");
  assert.equal(json.settled?.outcome, "YES");
  assert.equal(json.failing.length, 0);
  assert.equal(json.checks.length, 8);
  assert.ok(json.checks.every((c) => c.ok));
  assert.equal(json.urls.api, `https://resolution-trust.vercel.app/api/receipt/${addr}`);
});

test("GET /api/receipt/<market> flags mismatches with verified=false and non-empty failing list", async () => {
  // Record & pm-AMM say NO (2), but settling Pyth price $62.50 > $61.79 => rule says YES!
  const bad = makeMarket({ outcome: 2, pmWinningSide: 2, settlePrice: 6250_000000n });
  const addr = bad.pmMarket.toBase58();
  const handler = createReceiptHandler({
    readMarket: async () => bad,
    readUpgradeAuthority: async () => ({ authority: null, deploySlot: 530_000_000 }),
    nowSecs: () => RULE.endTs + 500,
  });

  const res = mockRes();
  await handler({ method: "GET", query: { market: addr }, url: `/api/receipt/${addr}` }, res);

  assert.equal(res.statusCode, 200);
  const json = res.body as ReceiptApiResponse;
  assert.equal(json.verified, false);
  assert.ok(json.failing.includes("outcome-recomputed"), `expected outcome-recomputed check to fail, got ${json.failing}`);
});

test("GET /api/receipt/<market> returns 400 for invalid address, 404 for unknown market, 204 for OPTIONS", async () => {
  const handler = createReceiptHandler({
    readMarket: async () => null,
    readUpgradeAuthority: async () => ({ authority: null, deploySlot: 0 }),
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
  // Empty addr exercises fallback HTML without requiring network in unit tests.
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
