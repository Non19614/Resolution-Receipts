import assert from "node:assert/strict";
import test from "node:test";
import {
  announceSettlementIsolated,
  fireAndForgetAnnouncement,
  formatTelegramAnnouncement,
  telegramConfigFromEnv,
  type TelegramConfig,
} from "../src/telegram";

const MOCK_TOKEN = "999999:MOCK_SECRET_BOT_TOKEN_DO_NOT_LEAK";
const MOCK_CHAT = "-100999888777";
const SAMPLE_MARKET = "8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z";

function makeConfig(overrides: Partial<TelegramConfig> = {}): TelegramConfig {
  return {
    enabled: true,
    botToken: MOCK_TOKEN,
    chatId: MOCK_CHAT,
    receiptApiBase: "https://resolution-trust.vercel.app",
    timeoutMs: 1500,
    ...overrides,
  };
}

test("telegram announcer is off by default when RT_TELEGRAM_ENABLED is unset or false", async () => {
  const cfg = telegramConfigFromEnv({});
  assert.equal(cfg.enabled, false);

  let called = 0;
  const res = await announceSettlementIsolated({
    market: SAMPLE_MARKET,
    config: cfg,
    fetchImpl: (async () => {
      called += 1;
      return new Response("{}");
    }) as typeof fetch,
  });
  assert.deepEqual(res, { sent: false, reason: "disabled" });
  assert.equal(called, 0);
});

test("telegram announcer posts only public facts (market, outcome, 8/8 checks, receipt link)", async () => {
  const sentPayloads: { url: string; body?: string }[] = [];
  const logs: { ev: string; data: Record<string, unknown> }[] = [];

  const mockFetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/api/receipt/")) {
      return new Response(
        JSON.stringify({
          market: SAMPLE_MARKET,
          name: "SOL/USD above $60.44",
          verified: true,
          checks: Array.from({ length: 8 }, () => ({ ok: true })),
          settled: { outcome: "NO" },
          urls: { receipt: `https://resolution-trust.vercel.app/receipt/${SAMPLE_MARKET}` },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    sentPayloads.push({ url, body: typeof init?.body === "string" ? init.body : undefined });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), { status: 200 });
  }) as typeof fetch;

  const res = await announceSettlementIsolated({
    market: SAMPLE_MARKET,
    config: makeConfig(),
    fetchImpl: mockFetch,
    onLog: (ev, data) => logs.push({ ev, data }),
  });

  assert.deepEqual(res, { sent: true, market: SAMPLE_MARKET, outcome: "NO", checks: "8/8" });
  assert.equal(sentPayloads.length, 1);
  assert.ok(sentPayloads[0].url.endsWith("/sendMessage"));

  const parsed = JSON.parse(sentPayloads[0].body ?? "{}") as { chat_id: string; text: string };
  assert.equal(parsed.chat_id, MOCK_CHAT);
  assert.ok(parsed.text.includes(SAMPLE_MARKET));
  assert.ok(parsed.text.includes("Outcome: NO"));
  assert.ok(parsed.text.includes("8/8 VERIFIED"));
  assert.ok(parsed.text.includes(`https://resolution-trust.vercel.app/receipt/${SAMPLE_MARKET}`));
  assert.ok(!parsed.text.includes(MOCK_TOKEN));

  // Verify logs never leak bot token or chat ID
  const logStr = JSON.stringify(logs);
  assert.ok(!logStr.includes(MOCK_TOKEN));
  assert.ok(!logStr.includes(MOCK_CHAT));
});

test("telegram announcer catches network errors, HTTP 500s, and timeouts without throwing or leaking secrets", async () => {
  const logs: { ev: string; data: Record<string, unknown> }[] = [];

  // Error message intentionally includes token & chat id to verify scrubbing
  const throwingFetch = (async (input: string | URL) => {
    const url = String(input);
    if (url.includes("/api/receipt/")) {
      return new Response(
        JSON.stringify({
          market: SAMPLE_MARKET,
          name: "SOL/USD above $60.44",
          verified: true,
          checks: Array.from({ length: 8 }, () => ({ ok: true })),
          settled: { outcome: "YES" },
          urls: { receipt: `https://resolution-trust.vercel.app/receipt/${SAMPLE_MARKET}` },
        }),
        { status: 200 },
      );
    }
    throw new Error(`network fail calling ${MOCK_TOKEN} for ${MOCK_CHAT}`);
  }) as typeof fetch;

  const res = await announceSettlementIsolated({
    market: SAMPLE_MARKET,
    config: makeConfig(),
    fetchImpl: throwingFetch,
    onLog: (ev, data) => logs.push({ ev, data }),
  });
  assert.deepEqual(res, { sent: false, reason: "telegram_error" });
  const serialized = JSON.stringify(logs);
  assert.ok(!serialized.includes(MOCK_TOKEN), "bot token leaked into log");
  assert.ok(!serialized.includes(MOCK_CHAT), "chat id leaked into log");
  assert.ok(serialized.includes("<redacted>"));

  // Receipt HTTP 500 caught cleanly
  const receipt500 = await announceSettlementIsolated({
    market: SAMPLE_MARKET,
    config: makeConfig(),
    fetchImpl: (async () => new Response("err", { status: 500 })) as typeof fetch,
  });
  assert.deepEqual(receipt500, { sent: false, reason: "receipt_error" });
});

test("fireAndForgetAnnouncement never blocks settlement even when Telegram hangs", () => {
  const hangingFetch = ((_input: string | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
    })) as typeof fetch;

  const start = Date.now();
  fireAndForgetAnnouncement({
    market: SAMPLE_MARKET,
    config: makeConfig({ timeoutMs: 500 }),
    fetchImpl: hangingFetch,
  });
  const elapsed = Date.now() - start;
  assert.ok(elapsed < 50, `fireAndForgetAnnouncement blocked for ${elapsed}ms`);

  // Void formatting sanity check
  const voidMsg = formatTelegramAnnouncement({
    market: SAMPLE_MARKET,
    name: "PYTH/USD > $0.0418",
    outcome: "VOID",
    passedChecks: 7,
    totalChecks: 7,
    verified: true,
    receiptUrl: `https://resolution-trust.vercel.app/receipt/${SAMPLE_MARKET}`,
  });
  assert.ok(voidMsg.includes("Outcome: VOID"));
  assert.ok(voidMsg.includes("7/7 VERIFIED"));
});
