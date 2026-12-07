import "./polyfills";
import "./style.css";
import { clear, h } from "./dom";
import { connectSolflare, throwawayWallet } from "./wallet";
import { clearPageWalletListeners, setWallet, wallet } from "./state";
import { humanError, receiptMarkIcon, themeIcon } from "./ui";
import { renderHome } from "./pages/home";
import { renderCreate } from "./pages/create";
import { renderMarket } from "./pages/market";
import { renderReceipt } from "./pages/receipt";
import { renderBench } from "./pages/bench";
import { renderCheck } from "./pages/check";
import { renderStatus } from "./pages/status";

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
  { href: "/create", label: "Create", sub: "Commit rules & launch on devnet" },
  { href: "/bench", label: "Bench", sub: "103 scripted local LiteSVM attacks" },
  { href: "/status", label: "Status", sub: "Keeper heartbeat & Pyth feeds" },
  { href: "/check", label: "Check", sub: "Inspect Polymarket / Kalshi rules" },
];

const desktopNav = h(
  "nav",
  { class: "nav-desktop", "aria-label": "Primary" },
  ...NAV_ITEMS.map((item) => h("a", { href: item.href, "data-link": true, "data-nav": item.href }, item.label)),
);

function currentTheme(): "light" | "dark" {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

const themeBtn = h("button", {
  class: "icon-btn press",
  type: "button",
  "aria-label": "Toggle color theme",
  title: "Switch dark / light theme",
});
function renderThemeBtn() {
  clear(themeBtn);
  themeBtn.append(themeIcon(currentTheme()));
}
themeBtn.addEventListener("click", (e) => {
  const next = currentTheme() === "dark" ? "light" : "dark";
  const apply = () => {
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("rt:theme", next); } catch { /* ignore */ }
    renderThemeBtn();
  };
  const rect = themeBtn.getBoundingClientRect();
  const x = (e as MouseEvent).clientX || rect.left + rect.width / 2;
  const y = (e as MouseEvent).clientY || rect.top + rect.height / 2;
  // Circular reveal transition if supported and motion is allowed
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const doc = document as any;
  if (!reduced && typeof doc.startViewTransition === "function") {
    document.documentElement.style.setProperty("--vt-x", `${x}px`);
    document.documentElement.style.setProperty("--vt-y", `${y}px`);
    document.documentElement.setAttribute("data-theme-switch", "true");
    doc.startViewTransition(apply).finished.finally(() => document.documentElement.removeAttribute("data-theme-switch"));
  } else {
    apply();
  }
});
renderThemeBtn();

let menuOpen = false;
let menuNodes: HTMLElement[] = [];
const burgerEl = h("span", { class: "burger", "aria-hidden": "true" }, h("i"), h("i"));
const menuBtn = h(
  "button",
  { class: "icon-btn press menu-toggle", type: "button", "aria-label": "Open menu", "aria-expanded": "false" },
  burgerEl,
);

function syncMenuBtn() {
  if (menuOpen) burgerEl.setAttribute("data-open", "true");
  else burgerEl.removeAttribute("data-open");
  menuBtn.setAttribute("aria-expanded", String(menuOpen));
  menuBtn.setAttribute("aria-label", menuOpen ? "Close menu" : "Open menu");
}

function closeMenu() {
  if (!menuOpen) return;
  menuOpen = false;
  for (const n of menuNodes) n.remove();
  menuNodes = [];
  syncMenuBtn();
}

function openMenu() {
  if (menuOpen) { closeMenu(); return; }
  menuOpen = true;
  syncMenuBtn();
  const scrim = h("button", { class: "menu-scrim", type: "button", "aria-label": "Close menu", onclick: closeMenu });
  const w = wallet.current;
  const drawerWallet = h("div", { class: "drawer-wallet" });
  if (w) {
    drawerWallet.append(
      h("div", { class: "row" }, h("span", { class: "wallet-dot" }), h("strong", { class: "small" }, w.label), h("span", { class: "wallet-addr" }, `${w.publicKey.toBase58().slice(0, 6)}…${w.publicKey.toBase58().slice(-4)}`)),
      h("button", { class: "btn small secondary press", type: "button", onclick: async () => { await w.disconnect?.(); setWallet(null); closeMenu(); } }, "Disconnect wallet"),
    );
  } else {
    drawerWallet.append(
      h("div", { class: "small muted" }, "Devnet wallet (optional for reading receipts)"),
      h("div", { class: "row" },
        h("button", { class: "btn small press", type: "button", onclick: async () => { closeMenu(); try { setWallet(await connectSolflare()); } catch (e) { toast(humanError(e), 7000); } } }, "Connect Solflare"),
        h("button", { class: "btn small secondary press", type: "button", onclick: () => { setWallet(throwawayWallet()); closeMenu(); } }, "Throwaway wallet"),
      ),
    );
  }
  const drawer = h(
    "div",
    { class: "mobile-drawer", role: "dialog", "aria-label": "Navigation menu" },
    ...NAV_ITEMS.map((item) =>
      h(
        "a",
        { class: "drawer-link", href: item.href, "data-link": true, "data-here": location.pathname.startsWith(item.href) ? "true" : undefined },
        h("span", {}, h("span", { class: "drawer-link-title" }, item.label), h("span", { class: "drawer-link-sub" }, item.sub)),
        location.pathname.startsWith(item.href) ? h("span", { class: "badge verified" }, "Here") : null,
      ),
    ),
    drawerWallet,
  );
  menuNodes = [scrim, drawer];
  document.body.append(scrim, drawer);
}
menuBtn.addEventListener("click", openMenu);
window.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

// Desktop pointer spotlight tracking for `.spot` cards
document.addEventListener("pointermove", (e) => {
  const card = (e.target as HTMLElement | null)?.closest<HTMLElement>(".spot");
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${e.clientX - r.left}px`);
  card.style.setProperty("--my", `${e.clientY - r.top}px`);
});

function renderWallet() {
  clear(walletBox);
  const w = wallet.current;
  if (w) {
    const addr = w.publicKey.toBase58();
    walletBox.append(
      h(
        "div",
        { class: "wallet-pill", title: `${w.label}: ${addr}` },
        h("span", { class: "wallet-dot", "aria-hidden": "true" }),
        h("span", { class: "wallet-label" }, w.label),
        h("span", { class: "wallet-addr" }, `${addr.slice(0, 4)}…${addr.slice(-4)}`),
        h("button", { class: "btn small secondary press", style: "min-height:30px;padding:0 10px", type: "button", onclick: async () => { await w.disconnect?.(); setWallet(null); } }, "Disconnect"),
      ),
    );
  } else {
    walletBox.append(
      h("button", {
        class: "btn small press",
        id: "connect-solflare",
        type: "button",
        onclick: async () => {
          try { setWallet(await connectSolflare()); }
          catch (e) { toast(humanError(e), 8000); }
        },
      }, "Connect Solflare"),
      h("button", {
        class: "btn small secondary press wallet-throwaway-desktop",
        id: "connect-throwaway",
        type: "button",
        title: "A key kept in this browser, devnet only",
        onclick: () => setWallet(throwawayWallet()),
      }, "Throwaway"),
    );
  }
}
wallet.listeners.push(renderWallet);

function syncActiveNav() {
  for (const a of desktopNav.querySelectorAll<HTMLAnchorElement>("a[data-nav]")) {
    const target = a.dataset.nav ?? "";
    const active = location.pathname === target || (target !== "/" && location.pathname.startsWith(target));
    if (active) a.setAttribute("data-here", "true");
    else a.removeAttribute("data-here");
  }
}

const routes: [RegExp, (m: RegExpMatchArray, root: HTMLElement) => void | Promise<void>][] = [
  [/^\/$/, (_m, r) => renderHome(r)],
  [/^\/create\/?$/, (_m, r) => renderCreate(r)],
  [/^\/market\/([1-9A-HJ-NP-Za-km-z]{32,44})\/?$/, (m, r) => renderMarket(r, m[1])],
  [/^\/receipt\/([1-9A-HJ-NP-Za-km-z]{32,44})\/?$/, (m, r) => renderReceipt(r, m[1])],
  [/^\/bench\/?$/, (_m, r) => renderBench(r)],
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
    h("div", { class: "card rise" },
      h("h1", {}, "Page not found"),
      h("p", { class: "lead" }, "No market, receipt, or page exists at this path."),
      h("a", { class: "btn press", href: "/", "data-link": true }, "Back to Resolution Receipts"),
    ),
  );
}

document.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest("a[data-link]") as HTMLAnchorElement | null;
  if (a && a.origin === location.origin) { e.preventDefault(); navigate(a.pathname + a.search); }
});
window.addEventListener("popstate", route);

app.append(
  h("header", { class: "site-header" },
    h("div", { class: "header-bar" },
      h("a", { class: "brand", href: "/", "data-link": true },
        h("span", { class: "brand-mark" }, receiptMarkIcon()),
        h("span", {}, h("span", { class: "brand-text-short" }, "Resolution "), "Receipts"),
      ),
      desktopNav,
      h("div", { class: "header-end" }, walletBox, themeBtn, menuBtn),
    ),
  ),
  view,
  h("footer", { class: "site-footer" },
    h("div", { class: "footer-card" },
      h("span", {}, "Solana devnet only · Mock USDC, no real money · Neither Resolution Trust nor pm-AMM is audited."),
      h("div", { class: "row" },
        h("a", { href: "/status", "data-link": true }, "Keeper status"),
        h("a", { href: "/bench", "data-link": true }, "Attack bench"),
        h("a", { href: "/check", "data-link": true }, "External markets"),
      ),
    ),
  ),
);
renderWallet();
route();
