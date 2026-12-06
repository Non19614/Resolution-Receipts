import "./polyfills";
import "./style.css";
import { clear, h } from "./dom";
import { connectSolflare, findSolflare, throwawayWallet } from "./wallet";
import { clearPageWalletListeners, setWallet, wallet } from "./state";
import { renderHome } from "./pages/home";
import { renderCreate } from "./pages/create";
import { renderMarket } from "./pages/market";
import { renderReceipt } from "./pages/receipt";
import { renderBench } from "./pages/bench";
import { renderCheck } from "./pages/check";
import { renderStatus } from "./pages/status";

const app = document.getElementById("app")!;
const view = h("main");
const walletBox = h("div", { class: "row" });

export function toast(msg: string, ms = 5000) {
  const t = h("div", { class: "toast" }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}

export function navigate(path: string) { history.pushState({}, "", path); route(); }

function renderWallet() {
  clear(walletBox);
  const w = wallet.current;
  if (w) {
    walletBox.append(h("span", { class: "small muted" }, `${w.label}: `), h("code", {}, `${w.publicKey.toBase58().slice(0, 4)}…${w.publicKey.toBase58().slice(-4)}`),
      h("button", { class: "btn small ghost", onclick: async () => { await w.disconnect?.(); setWallet(null); } }, "Disconnect"));
  } else {
    walletBox.append(
      h("button", { class: "btn small", id: "connect-solflare", onclick: async () => { try { setWallet(await connectSolflare()); } catch (e) { toast((e as Error).message, 8000); } } }, findSolflare() ? "Connect Solflare" : "Connect Solflare"),
      h("button", { class: "btn small ghost", id: "connect-throwaway", title: "A key kept in this browser, devnet only", onclick: () => setWallet(throwawayWallet()) }, "Throwaway wallet"),
    );
  }
}
wallet.listeners.push(renderWallet);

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
  clearPageWalletListeners();
  clear(view);
  window.scrollTo(0, 0);
  for (const [re, fn] of routes) {
    const m = location.pathname.match(re);
    if (m) { try { await fn(m, view); } catch (e) { view.append(h("div", { class: "callout bad" }, `Something went wrong: ${(e as Error).message}`)); console.error(e); } return; }
  }
  view.append(h("h1", {}, "Not found"), h("p", {}, h("a", { href: "/", "data-link": true }, "Back to the start")));
}

document.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest("a[data-link]") as HTMLAnchorElement | null;
  if (a && a.origin === location.origin) { e.preventDefault(); navigate(a.pathname + a.search); }
});
window.addEventListener("popstate", route);

app.append(
  h("header", { class: "top" },
    h("a", { class: "brand", href: "/", "data-link": true }, "✓ Resolution receipts"),
    h("nav", {}, h("a", { href: "/create", "data-link": true }, "Create a market"), h("a", { href: "/bench", "data-link": true }, "Attack bench"), h("a", { href: "/status", "data-link": true }, "Status"), h("a", { href: "/check", "data-link": true }, "Check Polymarket / Kalshi")),
    walletBox),
  view,
  h("footer", {}, "Solana devnet only. Mock USDC, no real money. Neither the Resolution Trust program nor the pm-AMM program is audited."),
);
renderWallet();
route();
