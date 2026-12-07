/**
 * Shared UI components for Resolution Receipts (docs/design-system.md).
 * Built in vanilla TypeScript using CSS variables; every verified badge is
 * gated by an explicit boolean tied to a real check.
 */
import type { Receipt } from "../../src/receipt";
import { h } from "./dom";

export const FEATURED_SETTLED_RECEIPT = "D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr";
export const FEATURED_VOIDED_RECEIPT = "8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ";

export function svgIcon(pathD: string, size = 16): HTMLElement {
  const wrap = h("span", {
    "aria-hidden": "true",
    style: `display:inline-flex;width:${size}px;height:${size}px;align-items:center;justify-content:center;flex-shrink:0`,
  });
  wrap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${pathD}</svg>`;
  return wrap;
}

export const checkIcon = (size = 13) => svgIcon('<polyline points="20 6 9 17 4 12"/>', size);
export const receiptMarkIcon = () =>
  svgIcon('<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2V3z"/><path d="M9 11l2 2 4-4"/>', 16);
export const arrowRightIcon = () => svgIcon('<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>', 16);
export const menuIcon = () => svgIcon('<line x1="4" y1="8" x2="20" y2="8"/><line x1="4" y1="16" x2="20" y2="16"/>', 18);
export const closeIcon = () => svgIcon('<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>', 18);
export const themeIcon = (theme: "light" | "dark") =>
  theme === "dark"
    ? svgIcon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>', 17)
    : svgIcon('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>', 16);

/**
 * Verified badge strictly tied to a real check result (`passed === true`).
 * Never displays a checkmark when `passed` is false.
 */
export function verifiedBadge(label: string, passed: boolean, failClass: "warn" | "bad" | "neutral" = "bad"): HTMLElement {
  if (passed) return h("span", { class: "badge verified" }, checkIcon(13), label);
  return h("span", { class: `badge ${failClass}` }, label);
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
 * 4-stage lifecycle stepper: Committed -> Trading -> Settled (or Voided) -> Receipt.
 * Driven strictly by real on-chain phase, or rendered as an overview when `preview` is true.
 */
export function lifecycleStepper(stage: LifecycleStage, opts: { receiptVerified?: boolean; preview?: boolean } = {}): HTMLElement {
  type State = "done" | "active" | "warn" | "bad" | "pending";
  let s1: State = "done", s2: State = "pending", s3: State = "pending", s4: State = "pending";
  let l3 = "Settled", sub3 = "Earliest Pyth update";
  let sub4 = "Anyone recomputes";

  if (opts.preview) {
    s1 = "done"; s2 = "done"; s3 = "done"; s4 = "done";
  } else if (stage === "committed") {
    s1 = "active"; s2 = "pending"; s3 = "pending"; s4 = "pending";
  } else if (stage === "trading") {
    s1 = "done"; s2 = "active"; s3 = "pending"; s4 = "pending";
  } else if (stage === "window") {
    s1 = "done"; s2 = "done"; s3 = "active"; sub3 = "Window / finalize";
  } else if (stage === "settled") {
    s1 = "done"; s2 = "done"; s3 = "done"; s4 = "active";
  } else if (stage === "receipt") {
    s1 = "done"; s2 = "done"; s3 = "done";
    s4 = opts.receiptVerified === false ? "bad" : "done";
    sub4 = opts.receiptVerified === false ? "Check failed" : "Checks passed";
  } else if (stage === "voided") {
    s1 = "done"; s2 = "done"; s3 = "warn"; l3 = "Voided"; sub3 = "No in-window update";
    s4 = opts.receiptVerified === false ? "bad" : "done";
    sub4 = "Void receipt";
  } else if (stage === "stuck") {
    s1 = "done"; s2 = "done"; s3 = "bad"; l3 = "Timed out"; sub3 = "Ready for void_market";
    s4 = "pending";
  }

  const steps: Array<{ n: string; title: string; sub: string; state: State }> = [
    { n: "1", title: "Committed", sub: "Rule hash on Solana", state: s1 },
    { n: "2", title: "Trading", sub: "pm-AMM YES / NO", state: s2 },
    { n: "3", title: l3, sub: sub3, state: s3 },
    { n: "4", title: "Receipt", sub: sub4, state: s4 },
  ];

  return h(
    "ol",
    { class: "stepper", "aria-label": "Market lifecycle" },
    ...steps.map((st) =>
      h(
        "li",
        { class: "step-item", "data-state": st.state },
        h("span", { class: "step-num", "aria-hidden": "true" }, st.state === "done" ? checkIcon(13) : st.n),
        h("span", { class: "step-text" }, h("span", { class: "step-title" }, st.title), h("span", { class: "step-sub" }, st.sub)),
      ),
    ),
  );
}

/** Accessible loading skeleton paired with readable text for reduced-motion users. */
export function skeletonCard(label: string, lines = 2): HTMLElement {
  const bars = [h("div", { class: "skeleton-line lg" })];
  for (let i = 0; i < lines; i++) bars.push(h("div", { class: i % 2 === 0 ? "skeleton-line md" : "skeleton-line sm" }));
  return h("div", { class: "skeleton-card", "aria-busy": "true", role: "status" }, ...bars, h("span", { class: "small muted" }, label));
}

export function skeletonGrid(count: number, label: string): HTMLElement {
  return h(
    "div",
    { class: `grid c${Math.min(count, 3)}`, "aria-busy": "true", role: "status" },
    ...Array.from({ length: count }, (_, i) => skeletonCard(i === 0 ? label : "Loading…", 1)),
  );
}

export function emptyState(title: string, body: string, action?: HTMLElement): HTMLElement {
  return h("div", { class: "empty-state" }, h("h3", {}, title), h("p", {}, body), action ?? null);
}

/** Translates raw Solana / Anchor / pm-AMM errors into calm, human-readable messages. */
export function humanError(err: unknown, context?: string): string {
  const raw = ((err as Error)?.message ?? String(err)).trim();
  const prefix = context ? `${context}: ` : "";
  if (/User rejected|rejected the request|cancelled/i.test(raw)) {
    return `${prefix}Transaction was cancelled in your wallet. Nothing was signed or sent.`;
  }
  if (/0x1777|SlippageExceeded|6007/i.test(raw)) {
    return `${prefix}Price moved past the 3% slippage limit while building the transaction. Retry to refresh the live quote.`;
  }
  if (/insufficient lamports|insufficient funds|Attempt to debit an account but found no record/i.test(raw)) {
    return `${prefix}Not enough devnet SOL or test USDC in your wallet. Use the devnet faucet buttons on this page and try again.`;
  }
  if (/429|Too Many Requests|rate.?limit/i.test(raw)) {
    return `${prefix}Solana devnet RPC rate-limited the request. Wait a few seconds and try again.`;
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
    return `${prefix}The 60-second correction delay after the window is still open. Finalization unlocks once it ends.`;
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
