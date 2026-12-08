import { h } from "./dom";

export interface FaucetStatusPayload {
  status: "ready" | "disabled" | "capped" | "empty" | "unconfigured" | "unavailable";
  enabled: boolean;
  killSwitch?: { envEnabled: boolean; kvDisabled: boolean; previewBlocked: boolean };
  network?: string;
  faucetPubkey?: string | null;
  solBalance?: number | null;
  musdcBalance?: number | null;
  grant?: { sol: number; musdc: number; ataRentSol?: number; maxCostSol?: number };
  reserveFloorSol?: number;
  dailyCap?: { used: number; limit: number; remaining: number; resetAtUtc: string };
  limits?: { perWalletHours: number; perIpDaily: number };
  message?: string;
  error?: string;
}

export function faucetStatusUrl(): string {
  const local = typeof location !== "undefined" && (location.hostname === "localhost" || location.hostname === "127.0.0.1");
  return local ? "https://resolution-trust.vercel.app/api/faucet" : "/api/faucet";
}

export async function fetchFaucetStatus(): Promise<FaucetStatusPayload> {
  const res = await fetch(faucetStatusUrl(), { method: "GET" });
  return (await res.json()) as FaucetStatusPayload;
}

export async function requestFaucetClaim(walletPubkey: string): Promise<{
  ok: boolean;
  statusCode: number;
  data: Record<string, unknown>;
}> {
  const res = await fetch("/api/faucet", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: walletPubkey }),
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = { error: `HTTP ${res.status}` };
  }
  return { ok: res.ok, statusCode: res.status, data };
}

/**
 * Renders the honest empty/unavailable state linking the official Solana devnet faucet
 * and the zero-funds verification path (pre-settled receipts + /audit).
 */
export function faucetFallbackBox(reason: string): HTMLElement {
  return h(
    "div",
    { class: "callout", style: "margin-top:10px" },
    h("strong", {}, "Devnet faucet unavailable: "),
    reason,
    h(
      "div",
      { class: "row", style: "margin-top:8px;gap:8px;flex-wrap:wrap" },
      h("a", { class: "btn small ghost", href: "https://faucet.solana.com/", target: "_blank", rel: "noreferrer" }, "Official Solana faucet ↗"),
      h("a", { class: "btn small ghost", href: "/receipt/8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z", "data-link": true }, "No-funds receipt (8MiFxK8a…)"),
      h("a", { class: "btn small ghost", href: "/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr", "data-link": true }, "Real-Solflare receipt"),
      h("a", { class: "btn small ghost", href: "/audit", "data-link": true }, "Audit all 33 markets"),
    ),
  );
}

export function killSwitchLabel(s: FaucetStatusPayload): string {
  if (s.killSwitch?.previewBlocked) return "Disabled on preview deployment";
  if (s.killSwitch?.kvDisabled) return "Paused via KV kill switch";
  if (s.killSwitch && !s.killSwitch.envEnabled) return "Disabled (env flag off)";
  if (s.status === "unconfigured") return "Not configured";
  if (s.status === "unavailable") return "Unavailable";
  return "Active (kill switch off)";
}
