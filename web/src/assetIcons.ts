/**
 * Crisp zero-dependency inline vector crypto & protocol badges for the Web3 UI.
 * Supports SOL, BTC, ETH, XAU (Gold), JUP, PYTH, Solana network, and Pyth oracle.
 */
import { h } from "./dom";

export type AssetSymbol = "SOL" | "BTC" | "ETH" | "XAU" | "JUP" | "PYTH";

export function symbolFromFeed(feedNameOrText: string | undefined | null): AssetSymbol {
  const s = String(feedNameOrText ?? "").toUpperCase();
  if (s.includes("BTC")) return "BTC";
  if (s.includes("ETH")) return "ETH";
  if (s.includes("XAU") || s.includes("GOLD")) return "XAU";
  if (s.includes("JUP")) return "JUP";
  if (s.includes("PYTH")) return "PYTH";
  return "SOL";
}

function svgMarkup(sym: AssetSymbol, size: number): string {
  switch (sym) {
    case "SOL":
      return `<svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs><linearGradient id="rtSolG" x1="6" y1="26" x2="26" y2="6" gradientUnits="userSpaceOnUse"><stop stop-color="#9945FF"/><stop offset="0.55" stop-color="#43B4CA"/><stop offset="1" stop-color="#14F195"/></linearGradient></defs>
        <circle cx="16" cy="16" r="15.5" fill="#10151C" stroke="rgba(255,255,255,0.14)"/>
        <path d="M9.6 20.8c.2-.2.5-.3.8-.3h12.8c.5 0 .7.6.4.9l-2.2 2.2c-.2.2-.5.3-.8.3H7.8c-.5 0-.7-.6-.4-.9l2.2-2.2Z" fill="url(#rtSolG)"/>
        <path d="M9.6 8.4c.2-.2.5-.3.8-.3h12.8c.5 0 .7.6.4.9l-2.2 2.2c-.2.2-.5.3-.8.3H7.8c-.5 0-.7-.6-.4-.9l2.2-2.2Z" fill="url(#rtSolG)"/>
        <path d="M21.4 14.5c-.2-.2-.5-.3-.8-.3H7.8c-.5 0-.7.6-.4.9l2.2 2.2c.2.2.5.3.8.3h12.8c.5 0 .7-.6.4-.9l-2.2-2.2Z" fill="url(#rtSolG)"/>
      </svg>`;
    case "BTC":
      return `<svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="15.5" fill="#F7931A" stroke="rgba(0,0,0,0.12)"/>
        <path d="M21.4 14.3c.3-2-1.2-3.1-3.3-3.8l.7-2.7-1.6-.4-.7 2.6c-.4-.1-.9-.2-1.3-.3l.7-2.7-1.6-.4-.7 2.7c-.4-.1-.7-.2-1-.2l-2.2-.6-.4 1.7s1.2.3 1.2.3c.7.2.8.6.8 1l-.8 3.1c.1 0 .1 0 .2.1h-.2l-1.1 4.4c-.1.2-.3.5-.8.4 0 0-1.2-.3-1.2-.3l-.8 1.9 2.1.5c.4.1.8.2 1.2.3l-.7 2.8 1.6.4.7-2.7c.4.1.9.2 1.3.3l-.7 2.7 1.6.4.7-2.8c2.8.5 4.9.3 5.8-2.2.7-2 0-3.2-1.5-4 1.1-.3 1.9-1 2.1-2.5Zm-3.8 5.3c-.5 2-3.9.9-5 .7l.9-3.6c1.1.3 4.6.8 4.1 2.9Zm.5-5.3c-.5 1.8-3.3.9-4.2.7l.8-3.2c.9.2 3.9.7 3.4 2.5Z" fill="#FFFDF8"/>
      </svg>`;
    case "ETH":
      return `<svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="15.5" fill="#627EEA" stroke="rgba(0,0,0,0.12)"/>
        <path d="M16 6.5v7.1l6 2.7-6-9.8Z" fill="#FFFFFF" fill-opacity="0.72"/>
        <path d="M16 6.5l-6 9.8 6-2.7V6.5Z" fill="#FFFFFF"/>
        <path d="M16 20.6v4.9l6-8.3-6 3.4Z" fill="#FFFFFF" fill-opacity="0.72"/>
        <path d="M16 25.5v-4.9l-6-3.4 6 8.3Z" fill="#FFFFFF"/>
        <path d="M16 19.4l6-3.1-6-2.7v5.8Z" fill="#FFFFFF" fill-opacity="0.45"/>
        <path d="M10 16.3l6 3.1v-5.8l-6 2.7Z" fill="#FFFFFF" fill-opacity="0.82"/>
      </svg>`;
    case "XAU":
      return `<svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs><linearGradient id="rtGoldG" x1="6" y1="6" x2="26" y2="26" gradientUnits="userSpaceOnUse"><stop stop-color="#F6D776"/><stop offset="0.55" stop-color="#D4A62A"/><stop offset="1" stop-color="#9A7111"/></linearGradient></defs>
        <circle cx="16" cy="16" r="15.5" fill="url(#rtGoldG)" stroke="rgba(0,0,0,0.15)"/>
        <path d="M10.5 20.5h11l-1.8-6h-7.4l-1.8 6Z" fill="#FFF8DC" fill-opacity="0.92" stroke="#6E4E07" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M12.6 14.5l1.1-3.2h4.6l1.1 3.2" stroke="#6E4E07" stroke-width="1.2" stroke-linejoin="round"/>
      </svg>`;
    case "JUP":
      return `<svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs><linearGradient id="rtJupG" x1="7" y1="24" x2="25" y2="8" gradientUnits="userSpaceOnUse"><stop stop-color="#19B5A8"/><stop offset="1" stop-color="#C7F284"/></linearGradient></defs>
        <circle cx="16" cy="16" r="15.5" fill="#102026" stroke="rgba(255,255,255,0.12)"/>
        <path d="M8.5 14.2c4.4-2.8 10.6-2.8 15 0" stroke="url(#rtJupG)" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M9.6 18.2c3.8-2 9-2 12.8 0" stroke="url(#rtJupG)" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M12 22c2.5-1.2 5.5-1.2 8 0" stroke="url(#rtJupG)" stroke-width="2.2" stroke-linecap="round"/>
        <circle cx="16" cy="9.6" r="1.9" fill="#C7F284"/>
      </svg>`;
    case "PYTH":
      return `<svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <circle cx="16" cy="16" r="15.5" fill="#6B3FA0" stroke="rgba(255,255,255,0.14)"/>
        <path d="M12.5 23.5V9.5h4.8c2.9 0 4.9 1.7 4.9 4.4 0 2.7-2 4.5-4.9 4.5h-2.1v5.1h-2.7Zm2.7-7.4h1.9c1.5 0 2.4-.8 2.4-2.2 0-1.3-.9-2.1-2.4-2.1h-1.9v4.3Z" fill="#FAF7FF"/>
      </svg>`;
  }
}

export function assetIcon(feedNameOrText: string | undefined | null, size = 24): HTMLElement {
  const sym = symbolFromFeed(feedNameOrText);
  const wrap = h("span", {
    class: "asset-icon",
    title: `${sym}/USD`,
    style: `width:${size}px;height:${size}px`,
  });
  wrap.innerHTML = svgMarkup(sym, size);
  return wrap;
}

export function solanaNetworkPill(): HTMLElement {
  return h(
    "span",
    { class: "web3-pill" },
    assetIcon("SOL", 16),
    h("span", { class: "pulse-dot", style: "width:7px;height:7px", "aria-hidden": "true" }),
    "Solana Devnet",
  );
}

export function pythOraclePill(): HTMLElement {
  return h(
    "span",
    { class: "web3-pill" },
    assetIcon("PYTH", 16),
    "Pyth Oracle",
  );
}

export function probMicroBar(yesProb: number): HTMLElement {
  const pct = Math.max(0, Math.min(100, yesProb * 100));
  return h(
    "div",
    { class: "prob-bar", title: `YES ${pct.toFixed(1)}% · NO ${(100 - pct).toFixed(1)}%` },
    h("div", { class: "prob-bar-yes", style: `width:${pct.toFixed(1)}%` }),
  );
}

export function walletIcon(kind: "phantom" | "solflare" | "throwaway", size = 16): HTMLElement {
  const wrap = h("span", {
    class: "asset-icon",
    "aria-hidden": "true",
    style: `width:${size}px;height:${size}px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0`,
  });
  if (kind === "phantom") {
    wrap.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#AB9FF2"/>
      <path d="M25.6 14.9c0 6.1-5.2 10.6-11.2 10.6-3.7 0-6.2-1.4-7.4-3.7-.3-.6.1-1.3.8-1.3h.6c1.1 0 2-.9 2-2 0-.6.5-1.1 1.1-1.1h.2c1.1 0 2-.9 2-2 0-4.9 3.6-8.9 8.3-8.9 2.2 0 3.6 1.6 3.6 4.4v4Z" fill="#FFFDF8"/>
      <ellipse cx="18.3" cy="14.4" rx="1.25" ry="1.85" fill="#2D235C"/>
      <ellipse cx="22.1" cy="14.4" rx="1.25" ry="1.85" fill="#2D235C"/>
    </svg>`;
  } else if (kind === "solflare") {
    wrap.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs><linearGradient id="rtSfG" x1="6" y1="26" x2="26" y2="6" gradientUnits="userSpaceOnUse"><stop stop-color="#FC6A1E"/><stop offset="0.55" stop-color="#FD9C2B"/><stop offset="1" stop-color="#FFE853"/></linearGradient></defs>
      <rect width="32" height="32" rx="8" fill="#18120E"/>
      <path d="M16 5.5c2.9 3.7 7.6 5.4 7.6 10.5 0 4.3-3.4 7.6-7.6 10.5-4.2-2.9-7.6-6.2-7.6-10.5 0-5.1 4.7-6.8 7.6-10.5Z" fill="url(#rtSfG)"/>
      <path d="M16 11.4c1.6 1.9 3.6 3.1 3.6 5.2 0 2-1.6 3.6-3.6 5-2-1.4-3.6-3-3.6-5 0-2.1 2-3.3 3.6-5.2Z" fill="#18120E"/>
    </svg>`;
  } else {
    wrap.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="8" cy="15" r="4"/><path d="m10.85 12.15 8.65-8.65"/><path d="m18 5 2 2"/><path d="m15 8 2 2"/>
    </svg>`;
  }
  return wrap;
}
