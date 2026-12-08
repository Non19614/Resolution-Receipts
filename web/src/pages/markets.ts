import type { RtMarket } from "../../../src/read";
import type { Receipt } from "../../../src/receipt";
import { pmYesPrice } from "../../../src/tx";
import { assetIcon, probMicroBar } from "../assetIcons";
import { clear, h, nowSecs, short } from "../dom";
import { liveStats } from "../state";
import { arrowRightIcon, emptyState, humanError, skeletonCard } from "../ui";
import { phaseBadge } from "./common";

export type MarketFilter = "all" | "open" | "settled" | "voided";

function isOpenPhase(phase: Receipt["phase"]): boolean {
  return phase === "before-event" || phase === "window-open" || phase === "awaiting-finalize" || phase === "finalizable" || phase === "stuck";
}

function fmtTimeLeft(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  if (s >= 86400) {
    const d = Math.floor(s / 86400);
    const hr = Math.floor((s % 86400) / 3600);
    return hr > 0 ? `${d}d ${hr}h left` : `${d}d left`;
  }
  if (s >= 3600) {
    const hr = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return m > 0 ? `${hr}h ${m}m left` : `${hr}h left`;
  }
  if (s >= 60) {
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem > 0 ? `${m}m ${rem}s left` : `${m}m left`;
  }
  return `${s}s left`;
}

function renderYesPriceCell(r: Receipt, market: RtMarket | undefined, now: number): HTMLElement {
  const yes = pmYesPrice(market?.pm?.raw, now);
  if (yes !== null) {
    const pct = (yes * 100).toFixed(1);
    const noPct = ((1 - yes) * 100).toFixed(1);
    return h(
      "td",
      { "data-label": "YES price (pm-AMM)" },
      h("div", { class: "row", style: "justify-content:space-between;gap:6px;margin-bottom:4px" },
        h("span", { class: "mono", style: "font-weight:700;color:var(--rt-ok)" }, `${pct}%`),
        h("span", { class: "small muted mono" }, `NO ${noPct}%`),
      ),
      probMicroBar(yes),
    );
  }
  if (r.settled) {
    return h(
      "td",
      { "data-label": "YES price (pm-AMM)" },
      h("div", { class: "mono", style: "font-weight:600" }, r.settled.outcome === "YES" ? "100%" : "0%"),
      h("div", { class: "small muted" }, "settled"),
    );
  }
  return h(
    "td",
    { "data-label": "YES price (pm-AMM)" },
    h("div", { class: "mono muted" }, "—"),
    h("div", { class: "small muted" }, r.voided ? "voided" : "closed"),
  );
}

function renderTimeOrOutcomeCell(r: Receipt, now: number): HTMLElement {
  if (r.phase === "settled" && r.settled) {
    const cls = r.settled.outcome === "YES" ? "color:var(--rt-ok)" : "color:var(--rt-ink)";
    return h(
      "td",
      { "data-label": "Time left / Outcome" },
      h("div", { class: "mono", style: `font-weight:700;${cls}` }, `${r.settled.outcome}${r.failing.length ? " (check fails)" : ""}`),
      h("div", { class: "small muted mono" }, `Pyth $${r.settled.price}`),
    );
  }
  if (r.phase === "voided") {
    return h(
      "td",
      { "data-label": "Time left / Outcome" },
      h("div", { class: "mono", style: "font-weight:600;color:var(--rt-warn)" }, "VOID"),
      h("div", { class: "small muted" }, "LP returnable"),
    );
  }
  if (r.phase === "stuck") {
    return h(
      "td",
      { "data-label": "Time left / Outcome" },
      h("div", { class: "mono", style: "font-weight:600;color:var(--rt-bad)" }, "Awaiting void"),
      h("div", { class: "small muted" }, "No in-window update"),
    );
  }
  if (r.phase === "before-event") {
    const rem = r.rule.endTs - now;
    return h(
      "td",
      { "data-label": "Time left / Outcome" },
      h("div", { class: "mono", style: "font-weight:600;color:var(--rt-ok)" }, fmtTimeLeft(rem)),
      h("div", { class: "small muted" }, "trading open"),
    );
  }
  if (r.phase === "window-open") {
    const rem = r.rule.endTs + r.rule.windowSecs - now;
    return h(
      "td",
      { "data-label": "Time left / Outcome" },
      h("div", { class: "mono", style: "font-weight:600;color:var(--rt-brand)" }, fmtTimeLeft(rem)),
      h("div", { class: "small muted" }, "settlement window"),
    );
  }
  if (r.phase === "finalizable") {
    return h(
      "td",
      { "data-label": "Time left / Outcome" },
      h("div", { class: "mono", style: "font-weight:600;color:var(--rt-brand)" }, "Ready to finalize"),
      h("div", { class: "small muted" }, "evidence recorded"),
    );
  }
  const finRem = Math.max(0, r.rule.endTs + r.rule.windowSecs + 60 - now);
  return h(
    "td",
    { "data-label": "Time left / Outcome" },
    h("div", { class: "mono", style: "font-weight:600;color:var(--rt-brand)" }, finRem > 0 ? `Finalizes in ${fmtTimeLeft(finRem).replace(" left", "")}` : "Ready to finalize"),
    h("div", { class: "small muted" }, "correction delay"),
  );
}

/**
 * Reusable filterable markets list (All / Open / Settled / Voided) with live pm-AMM YES price,
 * time left or settled outcome, and links to both `/market/<addr>` and `/receipt/<addr>`.
 */
export function marketsListWidget(
  markets: RtMarket[],
  receipts: Receipt[],
  initialFilter: MarketFilter = "all",
): HTMLElement {
  const byAddr = new Map(markets.map((m) => [m.pmMarket.toBase58(), m]));
  const now = nowSecs();

  // Sort: open markets first (soonest closing first), then terminal markets newest-first by committed slot.
  const slotOf = (addr: string) => Number(byAddr.get(addr)?.record.committedSlot.toString() ?? "0");
  const sorted = [...receipts].sort((a, b) => {
    const ao = isOpenPhase(a.phase) ? 0 : 1;
    const bo = isOpenPhase(b.phase) ? 0 : 1;
    if (ao !== bo) return ao - bo;
    if (ao === 0) return a.rule.endTs - b.rule.endTs;
    return slotOf(b.market) - slotOf(a.market);
  });

  const counts = {
    all: sorted.length,
    open: sorted.filter((r) => isOpenPhase(r.phase)).length,
    settled: sorted.filter((r) => r.phase === "settled").length,
    voided: sorted.filter((r) => r.phase === "voided").length,
  };

  let active: MarketFilter = initialFilter;
  const tabsEl = h("div", { class: "filter-tabs", role: "group", "aria-label": "Filter markets by status" });
  const bodyEl = h("div");

  function filterRows(f: MarketFilter): Receipt[] {
    if (f === "open") return sorted.filter((r) => isOpenPhase(r.phase));
    if (f === "settled") return sorted.filter((r) => r.phase === "settled");
    if (f === "voided") return sorted.filter((r) => r.phase === "voided");
    return sorted;
  }

  function renderTabs() {
    const defs: Array<{ key: MarketFilter; label: string; count: number }> = [
      { key: "all", label: "All", count: counts.all },
      { key: "open", label: "Open", count: counts.open },
      { key: "settled", label: "Settled", count: counts.settled },
      { key: "voided", label: "Voided", count: counts.voided },
    ];
    clear(tabsEl);
    for (const d of defs) {
      tabsEl.append(
        h(
          "button",
          {
            class: "filter-tab",
            type: "button",
            id: `filter-${d.key}`,
            "aria-pressed": active === d.key ? "true" : "false",
            onclick: () => {
              active = d.key;
              renderTabs();
              renderTable();
            },
          },
          d.label,
          h("span", { class: "filter-count mono" }, String(d.count)),
        ),
      );
    }
  }

  function renderTable() {
    const rows = filterRows(active);
    if (!rows.length) {
      bodyEl.replaceChildren(
        emptyState(
          `No ${active === "all" ? "" : `${active} `}markets right now`,
          active === "open"
            ? "Every devnet market has settled or been voided. Launch a new Pyth market from a template to trade live."
            : "No markets match this status filter on Solana devnet yet.",
          h("a", { class: "btn small", href: "/create", "data-link": true }, "Create a market"),
        ),
      );
      return;
    }

    bodyEl.replaceChildren(
      h(
        "div",
        { class: "table-wrap stack rise" },
        h(
          "table",
          { id: "markets-table" },
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              h("th", {}, "Question"),
              h("th", {}, "Status"),
              h("th", {}, "YES price (pm-AMM)"),
              h("th", {}, "Time left / Outcome"),
              h("th", {}, "Links"),
            ),
          ),
          h(
            "tbody",
            {},
            ...rows.map((r) =>
              h(
                "tr",
                {},
                h(
                  "td",
                  { "data-label": "Question" },
                  h(
                    "div",
                    { class: "row", style: "gap:10px;align-items:flex-start;flex-wrap:nowrap" },
                    assetIcon(r.rule.feedName, 24),
                    h(
                      "div",
                      { style: "min-width:0" },
                      h(
                        "a",
                        { href: `/market/${r.market}`, "data-link": true, style: "font-weight:600;color:var(--rt-ink)" },
                        r.name.length > 56 ? r.name.slice(0, 56) + "…" : r.name,
                      ),
                      h(
                        "div",
                        { class: "small muted mono" },
                        `${r.rule.feedName} · ${short(r.market)} · ${r.flow === "earliest-wins" ? "earliest wins" : "legacy"}`,
                      ),
                    ),
                  ),
                ),
                h("td", { "data-label": "Status" }, phaseBadge(r)),
                renderYesPriceCell(r, byAddr.get(r.market), now),
                renderTimeOrOutcomeCell(r, now),
                h(
                  "td",
                  { "data-label": "Links" },
                  h(
                    "div",
                    { class: "row", style: "gap:6px" },
                    h("a", { class: "btn small secondary", href: `/market/${r.market}`, "data-link": true }, "Market"),
                    h("a", { class: "btn small ghost", href: `/receipt/${r.market}`, "data-link": true }, "Receipt"),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  renderTabs();
  renderTable();

  return h("div", { id: "markets-list" }, tabsEl, bodyEl);
}

export async function renderMarkets(root: HTMLElement) {
  const param = new URLSearchParams(location.search).get("status");
  const initial: MarketFilter = param === "open" || param === "settled" || param === "voided" ? param : "all";
  const listEl = h("div", {}, skeletonCard("Reading on-chain markets and live pm-AMM reserves from Solana devnet…", 3));

  root.append(
    h("p", { class: "eyebrow" }, "Solana Devnet · Live On-Chain Register"),
    h(
      "div",
      { class: "spread" },
      h(
        "div",
        {},
        h("h1", { style: "margin-bottom:6px" }, "Devnet ", h("em", {}, "markets")),
        h(
          "p",
          { class: "lead", style: "margin-bottom:0" },
          "Every Resolution Trust market on Solana devnet — open, settled, and voided — with live pm-AMM YES probability, time left or settled outcome, and direct links to trade or audit.",
        ),
      ),
      h("a", { class: "btn", href: "/create", "data-link": true }, "Create a market", arrowRightIcon(15)),
    ),
    listEl,
  );

  try {
    const { snap, receipts } = await liveStats();
    if (!receipts.length) {
      listEl.replaceChildren(
        emptyState(
          "No markets on devnet yet",
          "Create the first self-settling market to see it listed here.",
          h("a", { class: "btn", href: "/create", "data-link": true }, "Create a market"),
        ),
      );
      return;
    }
    listEl.replaceChildren(marketsListWidget(snap.markets, receipts, initial));
  } catch (e) {
    listEl.replaceChildren(h("div", { class: "callout bad" }, humanError(e, "Could not load markets from Solana devnet")));
  }
}
