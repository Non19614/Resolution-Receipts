/**
 * Resolution Receipts shared UI primitives (docs/design-system.md).
 * Written from scratch in vanilla TypeScript: custom receipt-seal SVG loader,
 * animated 4-step lifecycle circuit, real-check verified badges, and error translator.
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
  wrap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${pathD}</svg>`;
  return wrap;
}

export const checkIcon = (size = 14) => svgIcon('<polyline points="20 6 9 17 4 12"/>', size);
export const crossIcon = (size = 14) => svgIcon('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>', size);
export const receiptMarkIcon = () =>
  svgIcon('<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2V3z"/><path d="M9 11l2 2 4-4"/>', 17);
export const arrowRightIcon = (size = 16) => svgIcon('<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>', size);
export const arrowDownIcon = (size = 15) => svgIcon('<path d="M12 5v14"/><path d="m5 12 7 7 7-7"/>', size);
export const themeIcon = (theme: "light" | "dark") =>
  theme === "dark"
    ? svgIcon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>', 17)
    : svgIcon('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>', 16);

/** Masked line-by-line display headline reveal. */
export function lineReveal(lines: string[], tag: "h1" | "h2" = "h1", className = ""): HTMLElement {
  return h(
    tag,
    { class: className },
    ...lines.map((line, i) =>
      h("span", { class: "lr-line" }, h("span", { class: "lr-inner", style: `--lr-i:${i}` }, line)),
    ),
  );
}

/**
 * Verified badge strictly gated by a real check boolean (`passed === true`).
 * Never renders a checkmark when `passed` is false.
 */
export function verifiedBadge(label: string, passed: boolean, failClass: "warn" | "bad" | "neutral" = "bad"): HTMLElement {
  if (passed) return h("span", { class: "badge verified" }, checkIcon(13), label);
  return h("span", { class: `badge ${failClass}` }, label);
}

/**
 * Signature Resolution Receipts SVG seal loader:
 * two-stroke receipt outline + mint verification checkmark drawing in sequence,
 * pulsing radial halo, and shimmering gradient caption.
 */
export function sealLoader(caption: string): HTMLElement {
  const svgWrap = h("div", { class: "rt-loader-mark" });
  svgWrap.innerHTML = `
    <span class="rt-halo" aria-hidden="true"></span>
    <svg class="rt-seal-svg" width="60" height="60" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <g class="rt-seal-group">
        <path class="rt-s1" pathLength="1" d="M16 10h32v44l-5.5-3.5L37 54l-5-3.5L27 54l-5.5-3.5L16 54V10z" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
        <path class="rt-s2" pathLength="1" d="M23 31.5l6.5 6.5L42 24" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
    </svg>`;
  return h(
    "div",
    { class: "rt-loader-screen", role: "status", "aria-busy": "true" },
    svgWrap,
    h("div", { class: "rt-caption" }, caption),
  );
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
 * Animated 4-node lifecycle circuit: Committed -> Trading -> Settled (or Voided) -> Receipt.
 * Shows traveling mint packets on lit segments and a violet waiting pulse on active stages.
 */
export function lifecycleCircuit(stage: LifecycleStage, opts: { receiptVerified?: boolean; animatePacket?: boolean; compact?: boolean } = {}): HTMLElement {
  type State = "done" | "active" | "warn" | "bad" | "pending";
  let s1: State = "done", s2: State = "pending", s3: State = "pending", s4: State = "pending";
  let l3 = "Settled", sub3 = "Pyth update";
  let sub4 = "Recompute";

  if (stage === "committed") {
    s1 = "active";
  } else if (stage === "trading") {
    s1 = "done"; s2 = "active";
  } else if (stage === "window") {
    s1 = "done"; s2 = "done"; s3 = "active"; sub3 = "Window open";
  } else if (stage === "settled") {
    s1 = "done"; s2 = "done"; s3 = "done"; s4 = "active"; sub4 = "Audit ready";
  } else if (stage === "receipt") {
    s1 = "done"; s2 = "done"; s3 = "done";
    s4 = opts.receiptVerified === false ? "bad" : "done";
    sub4 = opts.receiptVerified === false ? "Check fails" : "Verified";
  } else if (stage === "voided") {
    s1 = "done"; s2 = "done"; s3 = "warn"; l3 = "Voided"; sub3 = "LP returned";
    s4 = opts.receiptVerified === false ? "bad" : "done";
    sub4 = "Void receipt";
  } else if (stage === "stuck") {
    s1 = "done"; s2 = "done"; s3 = "bad"; l3 = "Timed out"; sub3 = "Voidable";
    s4 = "pending";
  }

  const nodes: Array<{ n: string; label: string; sub: string; state: State }> = [
    { n: "1", label: "Committed", sub: "Rule hash", state: s1 },
    { n: "2", label: "Trading", sub: "pm-AMM", state: s2 },
    { n: "3", label: l3, sub: sub3, state: s3 },
    { n: "4", label: "Receipt", sub: sub4, state: s4 },
  ];

  const children: HTMLElement[] = [];
  nodes.forEach((node, idx) => {
    const icon = node.state === "done" ? checkIcon(16) : node.state === "bad" ? crossIcon(16) : node.n;
    children.push(
      h(
        "div",
        { class: "circuit-node", "data-state": node.state },
        h(
          "div",
          { class: "circuit-dot" },
          node.state === "active" ? h("span", { class: "wait-pulse", "aria-hidden": "true" }) : null,
          icon,
        ),
        h("div", { class: "circuit-label" }, node.label),
        h("div", { class: "circuit-sub" }, node.sub),
      ),
    );
    if (idx < nodes.length - 1) {
      const lit = node.state === "done";
      const showPacket = opts.animatePacket && lit;
      children.push(
        h(
          "div",
          { class: "circuit-seg", "data-lit": lit ? "true" : "false", "aria-hidden": "true" },
          showPacket ? h("span", { class: "circuit-packet", style: `animation-delay:${idx * 320}ms` }) : null,
        ),
      );
    }
  });

  const circuit = h("div", { class: "circuit", role: "list", "aria-label": "Market lifecycle" }, ...children);
  if (opts.compact) return circuit;
  return h("div", { class: "stepper-panel rise" }, circuit);
}

/** Accessible inline skeleton card paired with status text. */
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
