/**
 * Resolution Receipts — standalone <rt-market market="..."> custom element.
 * Zero dependencies, Shadow DOM isolated. Fetches GET /api/receipt/<market>
 * and renders the plain-language ticket sentence + strictly gated Verified badge.
 *
 * Usage on any HTML page:
 *   <script type="module" src="https://resolution-trust.vercel.app/embed.js"></script>
 *   <rt-market market="At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo"></rt-market>
 */

const DEFAULT_API_BASE = "https://resolution-trust.vercel.app";
const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const STYLES = `
:host {
  display: block;
  font-family: "DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color: #161815;
  max-width: 560px;
}
.card {
  background: #fbf9f3;
  border: 1.5px solid #161815;
  border-radius: 6px;
  padding: 16px 18px;
  box-shadow: 4px 4px 0 #e6e0d2;
}
.top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #0f5c52;
}
.badge {
  font-family: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.05em;
  padding: 3px 8px;
  border-radius: 3px;
  border: 1.5px solid currentColor;
}
.badge.ok { color: #0f5c52; background: #e3efe9; }
.badge.bad { color: #9c2b23; background: #f6e3e0; }
.meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 6px;
  font-family: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: #5b6159;
}
.phase { font-weight: 600; color: #161815; }
.odds { color: #0f5c52; font-weight: 600; }
.q {
  margin: 0 0 10px;
  font-family: "Newsreader", Georgia, serif;
  font-size: 20px;
  line-height: 1.25;
  font-weight: 500;
  color: #161815;
}
.ticket-box {
  background: #f2ede2;
  border: 1px solid #d9d3c5;
  border-radius: 4px;
  padding: 10px 12px;
  margin-bottom: 12px;
}
.ticket {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.45;
  color: #1e211d;
}
.ticket.secondary {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px dashed #cfc8b8;
  color: #484e46;
}
.foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
  color: #5b6159;
}
.auth {
  font-family: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
}
.links {
  display: inline-flex;
  gap: 12px;
}
a {
  color: #0f5c52;
  font-weight: 600;
  text-decoration: none;
}
a:hover { text-decoration: underline; }
.state {
  font-size: 13px;
  color: #5b6159;
  padding: 8px 0;
}
.state.err { color: #9c2b23; }
button.retry {
  margin-top: 8px;
  font: 600 12px inherit;
  padding: 5px 10px;
  border: 1.5px solid #161815;
  border-radius: 4px;
  background: #fbf9f3;
  cursor: pointer;
}
`;

function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildView(data) {
  const checks = Array.isArray(data.checks) ? data.checks : [];
  const total = checks.length;
  const passed = checks.filter((c) => c.ok).length;
  const failing = Array.isArray(data.failing) ? data.failing : [];
  const isVerified = data.verified === true && failing.length === 0 && total > 0 && passed === total;

  let phaseBadge = String(data.phase || "unknown").toUpperCase();
  if (data.settled) phaseBadge = `SETTLED · ${data.settled.outcome}`;
  else if (data.voided) phaseBadge = "VOIDED";
  else if (data.phase === "before-event") phaseBadge = "OPEN · LIVE";

  const yesPrice = data.ticket && typeof data.ticket.yesPrice === "number" ? data.ticket.yesPrice : null;
  const oddsLine = yesPrice !== null && Number.isFinite(yesPrice)
    ? `YES ${(yesPrice * 100).toFixed(1)}% · NO ${((1 - yesPrice) * 100).toFixed(1)}%`
    : null;

  const primary = (data.ticket && (data.ticket.yes || data.ticket.summary)) || data.phaseText || "";
  const secondary = data.ticket && data.ticket.yes && data.ticket.no ? data.ticket.no : null;
  const auth = data.upgradeAuthority === null
    ? "Solana devnet · Upgrade authority: none"
    : `Solana devnet · Upgrade authority: ${String(data.upgradeAuthority).slice(0, 8)}…`;

  return {
    status: isVerified ? "verified" : "mismatch",
    badgeText: isVerified ? `VERIFIED · ${passed}/${total} CHECKS` : `MISMATCH · ${failing.length || total - passed} FAILED`,
    phaseBadge,
    question: data.question || data.name || data.market,
    primary,
    secondary,
    oddsLine,
    auth,
    marketUrl: (data.urls && data.urls.market) || `${DEFAULT_API_BASE}/market/${data.market}`,
    receiptUrl: (data.urls && data.urls.receipt) || `${DEFAULT_API_BASE}/receipt/${data.market}`,
  };
}

class RtMarketElement extends HTMLElement {
  static get observedAttributes() {
    return ["market", "amount", "api-base"];
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  connectedCallback() {
    this.load();
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal !== newVal && this.isConnected) this.load();
  }

  renderShell(inner) {
    this.shadowRoot.innerHTML = `<style>${STYLES}</style>${inner}`;
  }

  async load() {
    const market = (this.getAttribute("market") || "").trim();
    const amount = (this.getAttribute("amount") || "2").trim();
    const apiBase = (this.getAttribute("api-base") || DEFAULT_API_BASE).replace(/\/$/, "");

    if (!PUBKEY_RE.test(market)) {
      this.renderShell(`<div class="card"><div class="state err">Invalid Solana market address: <code>${esc(market || "(empty)")}</code></div></div>`);
      return;
    }

    this.renderShell(`<div class="card"><div class="state">Verifying ${esc(market.slice(0, 8))}… from Solana devnet…</div></div>`);

    try {
      const qs = amount ? `?amount=${encodeURIComponent(amount)}` : "";
      const res = await fetch(`${apiBase}/api/receipt/${encodeURIComponent(market)}${qs}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const vm = buildView(data);
      const badgeClass = vm.status === "verified" ? "badge ok" : "badge bad";
      const oddsHtml = vm.oddsLine ? `<span class="odds">${esc(vm.oddsLine)}</span>` : "";
      const primaryPrefix = vm.secondary ? "<strong>YES:</strong> " : "";
      const secondaryHtml = vm.secondary
        ? `<p class="ticket secondary"><strong>NO:</strong> ${esc(vm.secondary)}</p>`
        : "";
      this.renderShell(`
        <article class="card" data-status="${esc(vm.status)}">
          <header class="top">
            <span class="brand">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21v-16a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v16l-3 -2l-2 2l-2 -2l-2 2l-2 -2l-3 2"/><path d="M9 10l2 2l4 -4"/></svg>
              Resolution Receipts
            </span>
            <span class="${badgeClass}">${esc(vm.badgeText)}</span>
          </header>
          <div class="meta">
            <span class="phase">${esc(vm.phaseBadge)}</span>
            ${oddsHtml}
          </div>
          <h3 class="q">${esc(vm.question)}</h3>
          <div class="ticket-box">
            <p class="ticket">${primaryPrefix}${esc(vm.primary)}</p>
            ${secondaryHtml}
          </div>
          <footer class="foot">
            <span class="auth">${esc(vm.auth)}</span>
            <span class="links">
              <a href="${esc(vm.marketUrl)}" target="_blank" rel="noreferrer">Open market ↗</a>
              <a href="${esc(vm.receiptUrl)}" target="_blank" rel="noreferrer">Audit receipt ↗</a>
            </span>
          </footer>
        </article>
      `);
    } catch (err) {
      this.renderShell(`
        <div class="card">
          <div class="state err">Could not load receipt for <code>${esc(market.slice(0, 8))}…</code> (${esc(err && err.message ? err.message : String(err))}).</div>
          <button class="retry" type="button">Retry</button>
        </div>
      `);
      const btn = this.shadowRoot.querySelector("button.retry");
      if (btn) btn.addEventListener("click", () => this.load());
    }
  }
}

if (typeof customElements !== "undefined" && !customElements.get("rt-market")) {
  customElements.define("rt-market", RtMarketElement);
}
