import { code, copyButton, h, iso } from "../dom";
import { buildReceipt } from "../../../src/receipt";
import { chainSnapshot, receiptContext } from "../state";
import { checksList, explorer, factsTable, phaseBadge, shareUrl } from "./common";

export async function renderReceipt(root: HTMLElement, addr: string) {
  root.append(h("p", { class: "muted" }, "Recomputing the receipt from the chain in your browser…"));
  const snap = await chainSnapshot(true);
  const m = snap.markets.find((x) => x.pmMarket.toBase58() === addr);
  root.replaceChildren();
  if (!m) { root.append(h("h1", {}, "No receipt"), h("p", {}, "No Resolution Trust record exists for ", code(addr), " on devnet.")); return; }
  const r = buildReceipt(m, receiptContext(snap.upgrade));
  const pass = r.checks.filter((c) => c.ok).length;
  const verdict = r.failing.length === 0 ? "ok" : "bad";

  root.append(
    h("div", { class: "row" }, h("h1", { style: "margin:0" }, "Receipt"), phaseBadge(r)),
    h("p", { class: "lead" }, r.name),
    h("div", { class: `callout ${verdict}`, id: "receipt-verdict" }, h("strong", {}, r.failing.length === 0 ? `All ${r.checks.length} checks pass.` : `${r.failing.length} of ${r.checks.length} checks FAIL: ${r.failing.join(", ")}.`),
      " Recomputed in your browser just now from the chain (", h("span", { id: "recomputed-at" }, iso(Math.floor(Date.now() / 1000))), "). Nothing here comes from our servers."),
    r.settled
      ? h("div", { class: "card stat" }, h("div", { class: "n", id: "receipt-outcome" }, r.settled.outcome), h("div", { class: "l" }, `settled on the Pyth ${r.rule.feedName} update published ${iso(r.settled.publishTime)} (price ${r.settled.price}), by `, h("a", { href: explorer(r.settled.settler), target: "_blank", rel: "noreferrer" }, `${r.settled.settler.slice(0, 8)}…`), r.settled.settlerKind === "keeper" ? " (a keeper wallet)" : r.settled.settlerKind === "builder" ? " (the builder wallet)" : ""))
      : r.voided
        ? h("div", { class: "card stat" }, h("div", { class: "n", id: "receipt-outcome" }, "VOID"), h("div", { class: "l" }, `voided at slot ${r.voided.slot} by `, h("a", { href: explorer(r.voided.settler), target: "_blank", rel: "noreferrer" }, `${r.voided.settler.slice(0, 8)}…`), ` (no valid in-window update; pm-AMM stayed unresolved; LPs can reclaim matched liquidity on the `, h("a", { href: `/market/${addr}`, "data-link": true }, "market page"), ")"))
        : h("div", { class: "callout" }, r.phaseText),
    h("h2", {}, `Checks (${pass} of ${r.checks.length} pass)`), h("div", { class: "card" }, checksList(r.checks)),
    h("h2", {}, "Resolution Profile"), factsTable(r.facts),
    h("h2", {}, "Recompute it yourself, outside this page"),
    h("div", { class: "card" }, h("p", { class: "small" }, "These commands read only the chain and need no wallet and no key:"),
      h("pre", {}, `git clone <this repository> && cd resolution-trust && npm ci\nnpm run verify -- ${addr}\nnpm run market -- resolve ${addr}`),
      h("div", { class: "row" }, copyButton(`npm run verify -- ${addr}`, "Copy verify"), copyButton(`npm run market -- resolve ${addr}`, "Copy resolve"), copyButton(shareUrl(`/receipt/${addr}`), "Copy receipt link"),
        h("button", { class: "btn small ghost", type: "button", onclick: () => { const blob = new Blob([JSON.stringify(r, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2)], { type: "application/json" }); const a = h("a", { href: URL.createObjectURL(blob), download: `receipt-${addr}.json` }); document.body.append(a); a.click(); a.remove(); } }, "Download receipt (JSON)"))),
    h("h2", {}, "What this receipt does not prove"),
    h("div", { class: "callout" }, h("ul", { style: "margin:0 0 0 18px;padding:0" },
      h("li", {}, "That the Pyth update itself is genuine: that is checked by Pyth's own receiver program, not by this page. We only confirm which update settled the market and that it satisfied the committed rule."),
      h("li", {}, "That no earlier in-window update existed: the program keeps the earliest update anyone submitted. If nobody submitted the first one, a later one can settle the market. A keeper exists to prevent this, but we do not promise one was running."),
      h("li", {}, snap.upgrade === null ? "That the third-party PREDICT pm-AMM program is frozen or audited: Resolution Trust's own upgrade authority is permanently frozen on-chain (shown above), but pm-AMM is outside our control." : "That the program will never change: its upgrade authority is shown in the profile above and is not frozen."),
      h("li", {}, "That this is real money or an audited system: it is devnet, mock USDC, unaudited."))),
  );
}
