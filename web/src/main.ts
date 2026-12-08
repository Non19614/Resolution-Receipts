import "./polyfills";
import "./style.css";
import { clear, h } from "./dom";
import { connectPhantom, connectSolflare, throwawayWallet } from "./wallet";
import { clearPageWalletListeners, setWallet, wallet } from "./state";
import { crossIcon, humanError, menuIcon, receiptMarkIcon, themeIcon } from "./ui";
import { walletIcon } from "./assetIcons";
import { renderHome } from "./pages/home";
import { renderMarkets } from "./pages/markets";
import { renderCreate } from "./pages/create";
import { renderMarket } from "./pages/market";
import { renderReceipt } from "./pages/receipt";
import { renderBench } from "./pages/bench";
import { renderCheck } from "./pages/check";
import { renderStatus } from "./pages/status";
import { renderAudit } from "./pages/audit";
import { renderEmbedDemo } from "./pages/embed-demo";

const app = document.getElementById("app")!;
const view = h("main");
const walletBox = h("div", { class: "wallet-area" });

export function toast(msg: string, ms = 5000) {
  const t = h("div", { class: "toast", role: "status", "aria-live": "polite" }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}

export function navigate(path: string) {
  closeMenu();
  history.pushState({}, "", path);
  route();
}

const NAV_ITEMS = [
  { href: "/", label: "Overview", sub: "Featured receipt & live devnet proof" },
  { href: "/markets", label: "Markets", sub: "Open, settled & voided devnet markets" },
  { href: "/create", label: "Create", sub: "Commit rules & launch on devnet" },
  { href: "/bench", label: "Bench", sub: "103 local LiteSVM attack variants" },
  { href: "/audit", label: "Audit", sub: "Recompute every market in browser" },
  { href: "/status", label: "Status", sub: "Keeper heartbeat & Pyth feeds" },
  { href: "/embed-demo", label: "Embed", sub: "Live <rt-market> widget demo" },
  { href: "/check", label: "Check", sub: "Inspect Polymarket rules" },
];

const desktopNav = h(
  "nav",
  { class: "nav-desktop", "aria-label": "Primary" },
  ...NAV_ITEMS.map((item) => h("a", { href: item.href, "data-link": true, "data-nav": item.href }, item.label)),
);

function currentTheme(): "light" | "dark" {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

const themeBtn = h("button", {
  class: "icon-btn",
  type: "button",
  "aria-label": "Toggle color theme",
  title: "Switch archival paper / carbon dark mode",
});
function renderThemeBtn() {
  clear(themeBtn);
  themeBtn.append(themeIcon(currentTheme()));
}
themeBtn.addEventListener("click", () => {
  const next = currentTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("rt:theme", next); } catch { /* ignore */ }
  renderThemeBtn();
});
renderThemeBtn();

let menuOpen = false;
let menuNodes: HTMLElement[] = [];
const menuBtn = h("button", {
  class: "icon-btn menu-toggle",
  type: "button",
  "aria-label": "Open menu",
  "aria-expanded": "false",
});

function renderMenuBtn() {
  clear(menuBtn);
  menuBtn.append(menuOpen ? crossIcon(18) : menuIcon());
  menuBtn.setAttribute("aria-expanded", String(menuOpen));
  menuBtn.setAttribute("aria-label", menuOpen ? "Close menu" : "Open menu");
}

function closeMenu() {
  if (!menuOpen) return;
  menuOpen = false;
  for (const n of menuNodes) n.remove();
  menuNodes = [];
  renderMenuBtn();
}

function openMenu() {
  if (menuOpen) { closeMenu(); return; }
  menuOpen = true;
  renderMenuBtn();
  const scrim = h("button", { class: "menu-scrim", type: "button", "aria-label": "Close menu", onclick: closeMenu });
  const w = wallet.current;
  const drawerWallet = h("div", { class: "drawer-wallet" });
  if (w) {
    drawerWallet.append(
      h("div", { class: "row" }, h("span", { class: "wallet-dot" }), h("strong", { class: "small" }, w.label), h("span", { class: "wallet-addr" }, `${w.publicKey.toBase58().slice(0, 6)}…${w.publicKey.toBase58().slice(-4)}`)),
      h("button", { class: "btn small ghost", type: "button", onclick: async () => { await w.disconnect?.(); setWallet(null); closeMenu(); } }, "Disconnect wallet"),
    );
  } else {
    drawerWallet.append(
      h("div", { class: "small muted" }, "Devnet wallet (not needed to audit receipts)"),
      h("div", { class: "row" },
        h("button", { class: "btn small", type: "button", onclick: async () => { closeMenu(); try { setWallet(await connectPhantom()); } catch (e) { toast(humanError(e), 7000); } } }, walletIcon("phantom", 16), "Phantom"),
        h("button", { class: "btn small", type: "button", onclick: async () => { closeMenu(); try { setWallet(await connectSolflare()); } catch (e) { toast(humanError(e), 7000); } } }, walletIcon("solflare", 16), "Solflare"),
        h("button", { class: "btn small ghost", type: "button", onclick: () => { setWallet(throwawayWallet()); closeMenu(); } }, walletIcon("throwaway", 14), "Throwaway"),
      ),
    );
  }
  const drawer = h(
    "div",
    { class: "mobile-drawer", role: "dialog", "aria-label": "Navigation menu" },
    ...NAV_ITEMS.map((item) => {
      const active = item.href === "/" ? location.pathname === "/" : location.pathname.startsWith(item.href);
      return h(
        "a",
        { class: "drawer-link", href: item.href, "data-link": true, "data-here": active ? "true" : undefined },
        h("span", {}, h("span", { class: "drawer-link-title" }, item.label), h("span", { class: "drawer-link-sub" }, item.sub)),
        active ? h("span", { class: "badge ok" }, "Here") : null,
      );
    }),
    drawerWallet,
  );
  menuNodes = [scrim, drawer];
  document.body.append(scrim, drawer);
}
menuBtn.addEventListener("click", openMenu);
renderMenuBtn();
window.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

function renderWallet() {
  clear(walletBox);
  const w = wallet.current;
  if (w) {
    const addr = w.publicKey.toBase58();
    walletBox.append(
      h(
        "div",
        { class: "wallet-pill", title: `${w.label}: ${addr}` },
        walletIcon(w.kind, 16),
        h("span", { class: "wallet-label" }, w.label),
        h("span", { class: "wallet-addr" }, `${addr.slice(0, 4)}…${addr.slice(-4)}`),
        h("button", { class: "btn small ghost", style: "min-height:28px;padding:0 9px;border-width:1px", type: "button", onclick: async () => { await w.disconnect?.(); setWallet(null); } }, "Disconnect"),
      ),
    );
  } else {
    walletBox.append(
      h("button", {
        class: "btn small ghost",
        id: "connect-phantom",
        type: "button",
        title: "Connect Phantom extension (Solana Devnet)",
        onclick: async () => {
          try { setWallet(await connectPhantom()); }
          catch (e) { toast(humanError(e), 8000); }
        },
      }, walletIcon("phantom", 16), "Phantom"),
      h("button", {
        class: "btn small ghost",
        id: "connect-solflare",
        type: "button",
        title: "Connect Solflare extension (Solana Devnet)",
        onclick: async () => {
          try { setWallet(await connectSolflare()); }
          catch (e) { toast(humanError(e), 8000); }
        },
      }, walletIcon("solflare", 16), "Solflare"),
      h("button", {
        class: "btn small secondary wallet-throwaway-desktop",
        id: "connect-throwaway",
        type: "button",
        title: "A key kept in this browser, devnet only",
        onclick: () => setWallet(throwawayWallet()),
      }, walletIcon("throwaway", 14), "Throwaway"),
    );
  }
}
wallet.listeners.push(renderWallet);

function syncActiveNav() {
  for (const a of desktopNav.querySelectorAll<HTMLAnchorElement>("a[data-nav]")) {
    const target = a.dataset.nav ?? "";
    const active = target === "/" ? location.pathname === "/" : location.pathname.startsWith(target);
    if (active) a.setAttribute("data-here", "true");
    else a.removeAttribute("data-here");
  }
}

const routes: [RegExp, (m: RegExpMatchArray, root: HTMLElement) => void | Promise<void>][] = [
  [/^\/$/, (_m, r) => renderHome(r)],
  [/^\/markets\/?$/, (_m, r) => renderMarkets(r)],
  [/^\/create\/?$/, (_m, r) => renderCreate(r)],
  [/^\/market\/([1-9A-HJ-NP-Za-km-z]{32,44})\/?$/, (m, r) => renderMarket(r, m[1])],
  [/^\/receipt\/([1-9A-HJ-NP-Za-km-z]{32,44})\/?$/, (m, r) => renderReceipt(r, m[1])],
  [/^\/bench\/?$/, (_m, r) => renderBench(r)],
  [/^\/audit\/?$/, (_m, r) => renderAudit(r)],
  [/^\/embed-demo\/?$/, (_m, r) => renderEmbedDemo(r)],
  [/^\/check\/?$/, (_m, r) => renderCheck(r)],
  [/^\/status\/?$/, (_m, r) => renderStatus(r)],
];

async function route() {
  closeMenu();
  clearPageWalletListeners();
  clear(view);
  syncActiveNav();
  window.scrollTo(0, 0);
  for (const [re, fn] of routes) {
    const m = location.pathname.match(re);
    if (m) {
      try { await fn(m, view); }
      catch (e) {
        view.append(h("div", { class: "callout bad" }, humanError(e, "Could not load this view")));
        console.error(e);
      }
      return;
    }
  }
  view.append(
    h("div", { class: "folio rise" },
      h("h1", {}, "Page not found"),
      h("p", { class: "lead" }, "No market, receipt, or folio page exists at this path."),
      h("a", { class: "btn", href: "/", "data-link": true }, "Back to Resolution Receipts"),
    ),
  );
}

document.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest("a[data-link]") as HTMLAnchorElement | null;
  if (a && a.origin === location.origin) { e.preventDefault(); navigate(a.pathname + a.search); }
});
window.addEventListener("popstate", route);

app.append(
  h("header", { class: "masthead" },
    h("div", { class: "masthead-bar" },
      h("a", { class: "brand", href: "/", "data-link": true },
        h("span", { class: "brand-seal" }, receiptMarkIcon()),
        h("span", {}, h("span", { class: "brand-text-short" }, "Resolution "), "Receipts"),
      ),
      desktopNav,
      h("div", { class: "header-end" }, walletBox, themeBtn, menuBtn),
    ),
  ),
  view,
  h("footer", { class: "site-footer" },
    h("div", { class: "footer-bar" },
      h("span", {}, "Solana devnet only · Mock USDC, no real money · Neither Resolution Trust nor pm-AMM is audited."),
      h("div", { class: "row" },
        h("a", { href: "/markets", "data-link": true }, "Markets"),
        h("a", { href: "/audit", "data-link": true }, "Full audit"),
        h("a", { href: "/embed-demo", "data-link": true }, "Embed widget"),
        h("a", { href: "/status", "data-link": true }, "Keeper status"),
        h("a", { href: "/bench", "data-link": true }, "Attack bench"),
        h("a", { href: "/check", "data-link": true }, "External markets"),
      ),
    ),
  ),
);
renderWallet();
route();
