/**
 * Isolated read-only Telegram settlement announcer for the Railway keeper.
 *
 * Isolation guarantees:
 * - Behind feature flag RT_TELEGRAM_ENABLED=true (off by default).
 * - Holds zero wallet keys and zero custody; reads only public receipt facts.
 * - Wrapped in try/catch with short per-request timeouts (default 4s).
 * - Launched fire-and-forget (never awaited in the settlement loop) so Telegram
 *   outages can never block or delay a settlement or void.
 * - Never prints or logs RT_TELEGRAM_BOT_TOKEN or RT_TELEGRAM_CHAT_ID.
 */

export interface TelegramConfig {
  enabled: boolean;
  botToken: string | null;
  chatId: string | null;
  receiptApiBase: string;
  timeoutMs: number;
}

export interface ReceiptAnnouncementFacts {
  market: string;
  name: string;
  outcome: "YES" | "NO" | "VOID";
  passedChecks: number;
  totalChecks: number;
  verified: boolean;
  receiptUrl: string;
}

export type AnnounceResult =
  | { sent: true; market: string; outcome: string; checks: string }
  | { sent: false; reason: "disabled" | "unconfigured" | "receipt_error" | "telegram_error" };

export function telegramConfigFromEnv(env: Record<string, string | undefined> = process.env): TelegramConfig {
  const enabled = env.RT_TELEGRAM_ENABLED === "true";
  const botToken = env.RT_TELEGRAM_BOT_TOKEN?.trim() || null;
  const chatId = env.RT_TELEGRAM_CHAT_ID?.trim() || null;
  const receiptApiBase = (env.RT_RECEIPT_API_BASE ?? "https://resolution-trust.vercel.app").trim().replace(/\/$/, "");
  const rawTimeout = Number(env.RT_TELEGRAM_TIMEOUT_MS ?? 4000);
  const timeoutMs = Number.isFinite(rawTimeout) ? Math.max(500, Math.min(6000, Math.floor(rawTimeout))) : 4000;
  return { enabled, botToken, chatId, receiptApiBase, timeoutMs };
}

/** Formats strictly public receipt facts (market, outcome, receipt link, N/N check status). */
export function formatTelegramAnnouncement(facts: ReceiptAnnouncementFacts): string {
  const outcomeLine =
    facts.outcome === "VOID"
      ? "Outcome: VOID (no valid in-window Pyth update)"
      : `Outcome: ${facts.outcome}`;
  const statusLine = facts.verified
    ? `Receipt checks: ${facts.passedChecks}/${facts.totalChecks} VERIFIED`
    : `Receipt checks: ${facts.passedChecks}/${facts.totalChecks} MISMATCH`;
  return [
    `Resolution Receipts — ${facts.name}`,
    `Market: ${facts.market}`,
    outcomeLine,
    statusLine,
    `Verify receipt: ${facts.receiptUrl}`,
  ].join("\n");
}

function scrubSecrets(msg: string, config: TelegramConfig): string {
  let out = msg;
  if (config.botToken) out = out.split(config.botToken).join("<redacted>");
  if (config.chatId) out = out.split(config.chatId).join("<redacted>");
  return out.slice(0, 140);
}

/**
 * Fetches public receipt status and posts one read-only Telegram message.
 * Never throws under any failure condition.
 */
export async function announceSettlementIsolated(params: {
  market: string;
  config: TelegramConfig;
  fetchImpl?: typeof fetch;
  onLog?: (event: string, data: Record<string, unknown>) => void;
}): Promise<AnnounceResult> {
  const { market, config, onLog } = params;
  const fetchFn = params.fetchImpl ?? fetch;

  if (!config.enabled) return { sent: false, reason: "disabled" };
  if (!config.botToken || !config.chatId) {
    onLog?.("tg-skip", { market, reason: "unconfigured" });
    return { sent: false, reason: "unconfigured" };
  }

  let facts: ReceiptAnnouncementFacts;
  try {
    const receiptRes = await fetchFn(`${config.receiptApiBase}/api/receipt/${encodeURIComponent(market)}`, {
      method: "GET",
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    if (!receiptRes.ok) {
      onLog?.("tg-skip", { market, reason: `receipt-http-${receiptRes.status}` });
      return { sent: false, reason: "receipt_error" };
    }
    const data = (await receiptRes.json()) as {
      name?: string;
      verified?: boolean;
      checks?: { ok?: boolean }[];
      settled?: { outcome?: string } | null;
      voided?: unknown;
      urls?: { receipt?: string };
    };
    const checks = Array.isArray(data.checks) ? data.checks : [];
    const passedChecks = checks.filter((c) => c.ok === true).length;
    const totalChecks = checks.length;
    const rawOutcome = data.settled?.outcome;
    const outcome: "YES" | "NO" | "VOID" =
      rawOutcome === "YES" || rawOutcome === "NO" ? rawOutcome : "VOID";
    facts = {
      market,
      name: data.name || market.slice(0, 10),
      outcome,
      passedChecks,
      totalChecks,
      verified: data.verified === true && totalChecks > 0 && passedChecks === totalChecks,
      receiptUrl: data.urls?.receipt || `${config.receiptApiBase}/receipt/${market}`,
    };
  } catch (e) {
    onLog?.("tg-error", { market, stage: "receipt", error: scrubSecrets(String((e as Error)?.message ?? e), config) });
    return { sent: false, reason: "receipt_error" };
  }

  try {
    const text = formatTelegramAnnouncement(facts);
    const tgRes = await fetchFn(`https://api.telegram.org/bot${config.botToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: config.chatId,
        text,
        disable_web_page_preview: false,
      }),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    if (!tgRes.ok) {
      onLog?.("tg-error", { market, stage: "telegram", status: tgRes.status });
      return { sent: false, reason: "telegram_error" };
    }
    const checksStr = `${facts.passedChecks}/${facts.totalChecks}`;
    onLog?.("tg-posted", { market, outcome: facts.outcome, checks: checksStr });
    return { sent: true, market, outcome: facts.outcome, checks: checksStr };
  } catch (e) {
    onLog?.("tg-error", { market, stage: "telegram", error: scrubSecrets(String((e as Error)?.message ?? e), config) });
    return { sent: false, reason: "telegram_error" };
  }
}

/**
 * Detached fire-and-forget trigger for the keeper loop: returns immediately
 * and swallows all errors so settlement latency is never affected.
 */
export function fireAndForgetAnnouncement(params: {
  market: string;
  config: TelegramConfig;
  fetchImpl?: typeof fetch;
  onLog?: (event: string, data: Record<string, unknown>) => void;
}): void {
  if (!params.config.enabled) return;
  void announceSettlementIsolated(params).catch(() => undefined);
}
