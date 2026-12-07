import { copyButton, h, iso } from "../dom";
import { buildReceipt } from "../../../src/receipt";
import { chainSnapshot, receiptContext } from "../state";
import { emptyState, lifecycleCircuit, sealLoader, stageFromReceipt, verifiedBadge } from "../ui";
import { checksList, explorer, factsTable, phaseBadge, shareUrl } from "./common";

export async function renderReceipt(root: HTMLElement, addr: string) {
  root.append(
    h("p", { class: "eyebrow" }, "Independent browser verification"),
    h("h1", {}, "Receipt"),
    sealLoader("Recomputing rules, sources, and settlement straight from Solana devnet…"),
  );
  const snap = await chainSnapshot(true);
  const m = snap.markets.find((x) => x.pmMarket.toBase58() === addr);
  root.replaceChildren();
  if (!m) {
    root.append(
      h("h1", {}, "No receipt found"),
      emptyState("Not a Resolution Trust market", `No on-chain Resolution Trust record exists for ${addr} on Solana devnet.`, h("a", { class: "btn press", href: "/", "data-link": true }, "Browse live markets")),
    );
    return;
  }
  const r = buildReceipt(m, receiptContext(snap.upgrade));
  const pass = r.checks.filter((c) => c.ok).length;
  const allPass = r.failing.length === 0;
  const verdictClass = allPass ? "ok" : "bad";

  root.append(
    h("p", { class: "eyebrow" }, "Cryptographic audit · Recomputed in your browser"),
    h("div", { class: "spread" },
      h("div", {},
        h("h1", { style: "margin-bottom:6px" }, "Receipt"),
        h("p", { class: "lead", style: "margin-bottom:0" }, r.name),
      ),
      h("div", { class: "row" }, phaseBadge(r), h("a", { class: "btn small secondary press", href: `/market/${addr}`, "data-link": true }, "Market page")),
    ),
    lifecycleCircuit(stageFromReceipt(r, true), { receiptVerified: allPass, animatePacket: allPass }),

    h(
      "div",
      { class: "receipt-sheet rise" },
      h(
        "div",
        { class: `callout ${verdictClass}`, id: "receipt-verdict", style: "margin-top:0" },
        h("div", { class: "row", style: "margin-bottom:6px" },
          verifiedBadge(allPass ? `All ${r.checks.length} checks pass` : `${r.failing.length} of ${r.checks.length} checks FAIL`, allPass, "bad"),
          h("span", { class: "small muted" }, "Recomputed at ", h("span", { id: "recomputed-at", class: "mono" }, iso(Math.floor(Date.now() / 1000)))),
        ),
        h("div", { class: "small" },
          allPass
            ? `All ${r.checks.length} checks pass. Recomputed straight from Solana devnet accounts — nothing here comes from our servers.`
            : `Failing checks: ${r.failing.join(", ")}. Recomputed straight from Solana devnet accounts.`,
        ),
      ),

      r.settled
        ? h(
            "div",
            { class: "tile stamp", style: "margin-top:14px" },
            h("div", { class: "small muted" }, "Settled outcome"),
            h("div", { class: `fig-val ${allPass ? "mint" : "coral"}`, id: "receipt-outcome", style: "margin:4px 0" }, r.settled.outcome),
            h(
              "div",
              { class: "small muted" },
              `Pyth ${r.rule.feedName} published ${iso(r.settled.publishTime)} (price ${r.settled.price}), submitted by `,
              h("a", { href: explorer(r.settled.settler), target: "_blank", rel: "noreferrer", class: "mono" }, `${r.settled.settler.slice(0, 8)}…`),
              r.settled.settlerKind === "keeper" ? " (keeper wallet)" : r.settled.settlerKind === "builder" ? " (builder wallet)" : "",
            ),
          )
        : r.voided
          ? h(
              "div",
              { class: "tile stamp", style: "margin-top:14px" },
              h("div", { class: "small muted" }, "Terminal outcome"),
              h("div", { class: "fig-val", id: "receipt-outcome", style: "margin:4px 0;color:var(--rt-violet-fg)" }, "VOID"),
              h(
                "div",
                { class: "small muted" },
                `Voided at slot ${r.voided.slot} by `,
                h("a", { href: explorer(r.voided.settler), target: "_blank", rel: "noreferrer", class: "mono" }, `${r.voided.settler.slice(0, 8)}…`),
                " — no valid in-window update; pm-AMM stayed unresolved; LPs can reclaim matched liquidity on the ",
                h("a", { href: `/market/${addr}`, "data-link": true }, "market page"),
                ".",
              ),
            )
          : h("div", { class: "callout" }, r.phaseText),

      h("hr", { class: "receipt-divider" }),
      h("h2", { style: "margin-top:0" }, `Verification trail (${pass} of ${r.checks.length} pass)`),
      checksList(r.checks),
    ),

    h("h2", {}, "Resolution Profile"),
    factsTable(r.facts),

    h("h2", {}, "Recompute it yourself, outside this page"),
    h(
      "div",
      { class: "card spot rise" },
      h("p", { class: "small muted", style: "margin-top:0" }, "These commands read only Solana devnet and need no wallet and no API key:"),
      h("pre", {}, `git clone <this repository> && cd resolution-trust && npm ci\nnpm run verify -- ${addr}\nnpm run market -- resolve ${addr}`),
      h(
        "div",
        { class: "row" },
        copyButton(`npm run verify -- ${addr}`, "Copy verify"),
        copyButton(`npm run market -- resolve ${addr}`, "Copy resolve"),
        copyButton(shareUrl(`/receipt/${addr}`), "Copy receipt link"),
        h(
          "button",
          {
            class: "btn small secondary press",
            type: "button",
            onclick: () => {
              const blob = new Blob([JSON.stringify(r, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2)], { type: "application/json" });
              const a = h("a", { href: URL.createObjectURL(blob), download: `receipt-${addr}.json` });
              document.body.append(a);
              a.click();
              a.remove();
            },
          },
          "Download receipt JSON",
        ),
      ),
    ),

    h("h2", {}, "What this receipt does not prove"),
    h(
      "div",
      { class: "callout rise" },
      h(
        "ul",
        { style: "margin:0 0 0 18px;padding:0;display:flex;flex-direction:column;gap:6px" },
        h("li", {}, "That the Pyth update itself is genuine: that is checked by Pyth's receiver program, not this page. We confirm which update settled the market and that it satisfied the committed rule."),
        h("li", {}, "That no earlier in-window update existed: the program keeps the earliest update anyone submitted. If nobody submitted the first one, a later one can settle the market."),
        h("li", {}, snap.upgrade === null ? "That the third-party PREDICT pm-AMM program is frozen or audited: Resolution Trust's upgrade authority is permanently frozen on-chain, but pm-AMM is outside our control." : "That the program will never change: its upgrade authority is shown above and is not frozen."),
        h("li", {}, "That this is real money or an audited system: it runs on devnet with mock USDC and is unaudited."),
      ),
    ),
  );
}
