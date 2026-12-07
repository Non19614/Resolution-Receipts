/**
 * Resolution Receipts — Archival Folio UI Kit (docs/design-system.md).
 * Open-licensed Tabler Icons (MIT License, 1.6px stroke) rendered as crisp inline SVGs.
 * Verified badges and stamps are strictly gated by real on-chain / bench check results.
 */
import type { Receipt } from "../../src/receipt";
import { h } from "./dom";

export const FEATURED_SETTLED_RECEIPT = "D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr";
export const FEATURED_VOIDED_RECEIPT = "8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ";

/** Tabler Icons (MIT) inline SVG helper — zero runtime dependencies. */
export function tablerIcon(inner: string, size = 16): HTMLElement {
  const wrap = h("span", {
    "aria-hidden": "true",
    style: `display:inline-flex;width:${size}px;height:${size}px;align-items:center;justify-content:center;flex-shrink:0`,
  });
  wrap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  return wrap;
}

// Tabler Icons (MIT): check, x, receipt-2, arrow-right, menu-2, sun, moon, shield-check, activity
export const checkIcon = (size = 14) => tablerIcon('<path d="M5 12l5 5l10 -10" />', size);
export const crossIcon = (size = 14) => tablerIcon('<path d="M18 6l-12 12" /><path d="M6 6l12 12" />', size);
export const receiptMarkIcon = () =>
  tablerIcon('<path d="M5 21v-16a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v16l-3 -2l-2 2l-2 -2l-2 2l-2 -2l-3 2" /><path d="M9 10l2 2l4 -4" />', 18);
export const arrowRightIcon = (size = 16) => tablerIcon('<path d="M5 12l14 0" /><path d="M13 18l6 -6" /><path d="M13 6l6 6" />', size);
export const menuIcon = () => tablerIcon('<path d="M4 6l16 0" /><path d="M4 12l16 0" /><path d="M4 18l16 0" />', 18);
export const shieldCheckIcon = (size = 16) =>
  tablerIcon('<path d="M11.46 20.846a12 12 0 0 1 -7.96 -14.846a12 12 0 0 0 8.5 -3a12 12 0 0 0 8.5 3a12 12 0 0 1 -.09 7.06" /><path d="M15 19l2 2l4 -4" />', size);
export const shareIcon = (size = 15) =>
  tablerIcon('<path d="M6 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" /><path d="M18 6m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" /><path d="M18 18m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" /><path d="M8.7 10.7l6.6 -3.4" /><path d="M8.7 13.3l6.6 3.4" />', size);
export const themeIcon = (theme: "light" | "dark") =>
  theme === "dark"
    ? tablerIcon('<path d="M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0 -8 0" /><path d="M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7" />', 17)
    : tablerIcon('<path d="M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z" />', 16);

/**
 * Verified badge strictly gated by a real check boolean (`passed === true`).
 */
export function verifiedBadge(label: string, passed: boolean, failClass: "warn" | "bad" | "neutral" = "bad"): HTMLElement {
  if (passed) return h("span", { class: "badge verified" }, checkIcon(13), label);
  return h("span", { class: `badge ${failClass}` }, label);
}

/**
 * Double-bordered folio ink stamp (`rt-thump` spring press).
 */
export function folioStamp(text: string, tone: "ok" | "warn" | "bad" | "brand" = "ok", compact = false): HTMLElement {
  return h("span", { class: `stamp ${tone}${compact ? " sm" : ""}` }, text);
}

/**
 * Chronometer ECG heartbeat SVG trace for /status keeper telemetry.
 */
export function heartbeatEcg(): HTMLElement {
  const wrap = h("div", { class: "ecg-wrap", "aria-hidden": "true" });
  wrap.innerHTML = `<svg class="ecg-svg" viewBox="0 0 360 44" preserveAspectRatio="none">
    <line class="ecg-grid" x1="0" y1="24" x2="360" y2="24" />
    <path class="ecg-trace" d="M0 24 H84 L96 24 L105 7 L115 38 L124 17 L133 24 H228 L240 24 L249 10 L258 35 L267 19 L275 24 H360" />
  </svg>`;
  return wrap;
}

export type LifecycleStage = "committed" | "trading" | "window" | "settled" | "voided" | "stuck" | "receipt";

export function stageFromReceipt(r: Receipt, onReceiptPage = false): LifecycleStage {
  if (r.phase === "settled") return onReceiptPage ? "receipt" : "settled";
  if (r.phase === "voided") return "voided";
  if (r.phase === "stuck") return "stuck";
  if (r.phase === "before-event") return "trading";
  return "window";
}

/**
 * 4-column ruled Archival Folio lifecycle stepper: Committed -> Trading -> Settled -> Receipt.
 */
export function lifecycleStepper(stage: LifecycleStage, opts: { receiptVerified?: boolean; preview?: boolean } = {}): HTMLElement {
  type State = "done" | "active" | "warn" | "bad" | "pending";
  let s1: State = "done", s2: State = "pending", s3: State = "pending", s4: State = "pending";
  let t3 = "Settled", sub3 = "Earliest Pyth update";
  let t4 = "Receipt", sub4 = "Recomputable by anyone";

  if (opts.preview) {
    s1 = "done"; s2 = "done"; s3 = "done"; s4 = "done";
  } else if (stage === "committed") {
    s1 = "active";
  } else if (stage === "trading") {
    s1 = "done"; s2 = "active";
  } else if (stage === "window") {
    s1 = "done"; s2 = "done"; s3 = "active"; t3 = "Settlement Window"; sub3 = "Accepting earliest Pyth";
  } else if (stage === "settled") {
    s1 = "done"; s2 = "done"; s3 = "done"; s4 = "active"; sub4 = "Ready to audit";
  } else if (stage === "receipt") {
    s1 = "done"; s2 = "done"; s3 = "done";
    s4 = opts.receiptVerified === false ? "bad" : "done";
    t4 = opts.receiptVerified === false ? "Check Failed" : "Receipt Verified";
    sub4 = opts.receiptVerified === false ? "Inspect failing line" : "All browser checks pass";
  } else if (stage === "voided") {
    s1 = "done"; s2 = "done"; s3 = "warn"; t3 = "Voided"; sub3 = "No in-window update";
    s4 = opts.receiptVerified === false ? "bad" : "done";
    t4 = "Void Receipt"; sub4 = "Matched LP returnable";
  } else if (stage === "stuck") {
    s1 = "done"; s2 = "done"; s3 = "bad"; t3 = "Timed Out"; sub3 = "Ready for void_market";
    s4 = "pending";
  }

  const cells: Array<{ num: string; stageName: string; title: string; sub: string; state: State }> = [
    { num: "01", stageName: "Committed", title: "Rule Locked", sub: "SHA-256 on Solana", state: s1 },
    { num: "02", stageName: "Trading", title: "pm-AMM Pool", sub: "Buy, sell, redeem", state: s2 },
    { num: "03", stageName: t3, title: t3, sub: sub3, state: s3 },
    { num: "04", stageName: "Receipt", title: t4, sub: sub4, state: s4 },
  ];

  return h(
    "ol",
    { class: "ledger-stepper", "aria-label": "Market lifecycle" },
    ...cells.map((c) => {
      const prefix = c.state === "done" ? checkIcon(12) : c.state === "bad" ? crossIcon(12) : c.state === "active" ? "●" : "○";
      return h(
        "li",
        { class: "ls-cell", "data-state": c.state },
        h("div", { class: "ls-kicker" }, prefix, ` ${c.num} · ${c.stageName}`),
        h("div", { class: "ls-title" }, c.title),
        h("div", { class: "ls-sub" }, c.sub),
      );
    }),
  );
}

/** Accessible skeleton loader paired with readable status caption. */
export function skeletonCard(label: string, lines = 2): HTMLElement {
  const bars = [h("div", { class: "skeleton-line lg" })];
  for (let i = 0; i < lines; i++) bars.push(h("div", { class: i % 2 === 0 ? "skeleton-line md" : "skeleton-line sm" }));
  return h("div", { class: "skeleton-card", "aria-busy": "true", role: "status" }, ...bars, h("span", { class: "small muted mono" }, label));
}

export function skeletonGrid(count: number, label: string): HTMLElement {
  return h(
    "div",
    { class: `grid c${Math.min(count, 3)}`, "aria-busy": "true", role: "status" },
    ...Array.from({ length: count }, (_, i) => skeletonCard(i === 0 ? label : "Loading…", 1)),
  );
}

export function emptyState(title: string, body: string, action?: HTMLElement): HTMLElement {
  return h("div", { class: "empty-state rise" }, h("h3", {}, title), h("p", {}, body), action ?? null);
}

/** Translates raw Solana / Anchor / pm-AMM errors into plain English with a clear recovery hint. */
export function humanError(err: unknown, context?: string): string {
  const raw = ((err as Error)?.message ?? String(err)).trim();
  const prefix = context ? `${context}: ` : "";
  if (/User rejected|rejected the request|cancelled/i.test(raw)) {
    return `${prefix}Transaction cancelled in your wallet. Nothing was signed or sent.`;
  }
  if (/0x1777|SlippageExceeded|6007/i.test(raw)) {
    return `${prefix}Price moved past the 3% slippage limit while building the transaction. Retry to refresh the live quote.`;
  }
  if (/insufficient lamports|insufficient funds|Attempt to debit an account but found no record/i.test(raw)) {
    return `${prefix}Not enough devnet SOL or test USDC. Use the faucet buttons on this page and try again.`;
  }
  if (/429|Too Many Requests|rate.?limit/i.test(raw)) {
    return `${prefix}Solana devnet RPC rate-limited the request. Wait a few seconds and retry.`;
  }
  if (/BeforeWindow|6011/i.test(raw)) {
    return `${prefix}Too early — the Pyth update was published before the market's event time.`;
  }
  if (/AfterWindow|6012/i.test(raw)) {
    return `${prefix}The settlement window has already closed for this Pyth update.`;
  }
  if (/NotEarlier|6016/i.test(raw)) {
    return `${prefix}An earlier in-window Pyth update is already recorded on-chain, so this later update was refused.`;
  }
  if (/TooEarlyToFinalize|6017/i.test(raw)) {
    return `${prefix}The 60-second correction delay after the window is still open.`;
  }
  if (/TooEarlyToVoid|6020/i.test(raw)) {
    return `${prefix}The void grace period has not passed yet.`;
  }
  if (/blockhash not found|TransactionExpiredBlockheightExceededError/i.test(raw)) {
    return `${prefix}The devnet blockhash expired before confirmation. Please retry.`;
  }
  if (/Failed to fetch|NetworkError|fetch failed/i.test(raw)) {
    return `${prefix}Could not reach Solana devnet RPC. Check your connection and retry.`;
  }
  return `${prefix}${raw.slice(0, 220)}`;
}
