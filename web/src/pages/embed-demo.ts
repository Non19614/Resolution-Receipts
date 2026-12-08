import { copyButton, h } from "../dom";

const OPEN_MARKET = "At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo";
const SETTLED_EXTERNAL_MARKET = "8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z";

let scriptLoaded = false;
function ensureEmbedScript(): Promise<void> {
  if (scriptLoaded || customElements.get("rt-market")) {
    scriptLoaded = true;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.type = "module";
    s.src = "/embed.js";
    s.onload = () => { scriptLoaded = true; resolve(); };
    s.onerror = () => resolve();
    document.head.appendChild(s);
  });
}

export async function renderEmbedDemo(root: HTMLElement) {
  await ensureEmbedScript();

  const apiBase =
    location.hostname === "localhost" || location.hostname === "127.0.0.1"
      ? "https://resolution-trust.vercel.app"
      : location.origin;

  const snippet = `<script type="module" src="https://resolution-trust.vercel.app/embed.js"></script>\n<rt-market market="${OPEN_MARKET}" amount="2"></rt-market>`;

  const liveInput = h("input", {
    id: "embed-market-input",
    type: "text",
    value: OPEN_MARKET,
    placeholder: "Paste any Solana devnet market pubkey…",
  }) as HTMLInputElement;
  const liveAmount = h("input", {
    id: "embed-amount-input",
    type: "number",
    min: "0.1",
    step: "0.5",
    value: "2",
    style: "max-width:120px",
  }) as HTMLInputElement;
  const customMount = h("div", { id: "embed-custom-mount", style: "margin-top:14px" });

  function mountWidget(market: string, amount: string): HTMLElement {
    const el = document.createElement("rt-market");
    el.setAttribute("market", market.trim());
    el.setAttribute("amount", amount.trim() || "2");
    el.setAttribute("api-base", apiBase);
    return el;
  }

  function refreshCustom() {
    customMount.replaceChildren(mountWidget(liveInput.value, liveAmount.value));
  }
  refreshCustom();

  root.append(
    h("p", { class: "eyebrow" }, "Embed proof · Custom element <rt-market>"),
    h("h1", {}, "Embed a verified market ", h("em", {}, "in two lines of HTML")),
    h(
      "p",
      { class: "lead" },
      "This page uses ",
      h("code", {}, "<rt-market>"),
      " exactly the way a third-party blog, forum, or community site would. Each widget runs in isolated Shadow DOM, calls ",
      h("code", {}, "GET /api/receipt/<market>"),
      ", and gates its Verified badge strictly on all on-chain checks passing.",
    ),

    h(
      "div",
      { class: "folio rise", style: "margin-bottom:24px" },
      h("div", { class: "eyebrow", style: "margin-bottom:8px" }, "Simulated third-party post · Community trading digest"),
      h("h2", { style: "margin:0 0 8px" }, "Weekly SOL/USD pool & last settlement receipt"),
      h(
        "p",
        { class: "small muted", style: "margin:0 0 18px" },
        "No wallet SDK, no build step, and no trust in the post author's screenshot — both cards below fetch live Solana devnet checks directly via ",
        h("code", {}, "/embed.js"),
        ":",
      ),
      h(
        "div",
        { class: "grid c2", style: "gap:20px;align-items:start" },
        h(
          "div",
          {},
          h("div", { class: "eyebrow", style: "margin-bottom:8px" }, "1. Open market (live pm-AMM ticket)"),
          mountWidget(OPEN_MARKET, "2"),
        ),
        h(
          "div",
          {},
          h("div", { class: "eyebrow", style: "margin-bottom:8px" }, "2. Settled market (external creator DKVE1481…)"),
          mountWidget(SETTLED_EXTERNAL_MARKET, "2"),
        ),
      ),
    ),

    h("h2", {}, "Drop-in HTML snippet"),
    h(
      "div",
      { class: "card rise", style: "margin-bottom:24px" },
      h("pre", { id: "embed-snippet" }, snippet),
      h("div", { class: "row", style: "margin-top:12px" }, copyButton(snippet, "Copy embed HTML"), h("a", { class: "btn small ghost", href: "/audit", "data-link": true }, "Audit all markets →")),
    ),

    h("h2", {}, "Try any devnet market address"),
    h(
      "div",
      { class: "card rise" },
      h(
        "div",
        { class: "row", style: "align-items:flex-end;gap:12px" },
        h("div", { style: "flex:1;min-width:220px" }, h("label", { for: "embed-market-input", style: "margin-top:0" }, "Market address"), liveInput),
        h("div", {}, h("label", { for: "embed-amount-input", style: "margin-top:0" }, "Ticket mUSDC"), liveAmount),
        h("button", { class: "btn", id: "embed-render-btn", type: "button", onclick: refreshCustom }, "Render widget"),
      ),
      customMount,
    ),
  );
}
