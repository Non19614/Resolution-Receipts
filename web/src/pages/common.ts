import { code, copyButton, h } from "../dom";
import { checkIcon, folioStamp } from "../ui";
import type { Check, Fact, Receipt } from "../../../src/receipt";

const KIND_TEXT: Record<Fact["kind"], string> = {
  verified: "verified on chain",
  stated: "stated by rules",
  limit: "known limit",
};

/** The Resolution Profile: facts, each with its basis and the command that checks it. */
export function factsTable(facts: Fact[]): HTMLElement {
  return h(
    "div",
    { class: "table-wrap stack rise" },
    h(
      "table",
      {},
      h("thead", {}, h("tr", {}, h("th", {}, "Fact"), h("th", {}, "What it is"), h("th", {}, "Basis"), h("th", {}, "Check it yourself"))),
      h(
        "tbody",
        {},
        ...facts.map((f) =>
          h(
            "tr",
            {},
            h("td", { "data-label": "Fact" }, h("strong", {}, f.label)),
            h("td", { "data-label": "What it is" }, f.value),
            h(
              "td",
              { "data-label": "Basis" },
              f.kind === "verified"
                ? h("span", { class: "badge verified" }, checkIcon(13), KIND_TEXT[f.kind])
                : h("span", { class: `badge ${f.kind}` }, KIND_TEXT[f.kind]),
            ),
            h(
              "td",
              { "data-label": "Check it yourself" },
              f.verify
                ? h("div", { class: "row" }, code(f.verify), copyButton(f.verify))
                : h("span", { class: "muted small" }, "—"),
            ),
          ),
        ),
      ),
    ),
  );
}

/**
 * Animated receipt check ledger: rows cascade via `rt-line-in` clip-path wipe (70ms stagger)
 * with double-bordered PASS / FAIL stamps and independent CLI recompute commands.
 */
export function checksList(checks: Check[]): HTMLElement {
  return h(
    "div",
    { class: "table-wrap stack", style: "margin:10px 0 0;box-shadow:none" },
    h(
      "table",
      {},
      h("thead", {}, h("tr", {}, h("th", {}, "#"), h("th", {}, "Verification check"), h("th", {}, "Result"), h("th", {}, "Recompute"))),
      h(
        "tbody",
        {},
        ...checks.map((c, idx) =>
          h(
            "tr",
            { class: `check-ledger-row${c.ok ? "" : " fail-row"}`, style: `animation-delay:${idx * 70}ms` },
            h("td", { "data-label": "#", class: "mono muted" }, String(idx + 1).padStart(2, "0")),
            h("td", { "data-label": "Check" },
              h("strong", {}, c.label),
              h("div", { class: "small muted", style: "margin-top:3px" }, c.detail),
            ),
            h("td", { "data-label": "Result" }, folioStamp(c.ok ? "PASS" : "FAIL", c.ok ? "ok" : "bad", true)),
            h("td", { "data-label": "Recompute" }, h("div", { class: "row" }, code(c.verify), copyButton(c.verify))),
          ),
        ),
      ),
    ),
  );
}

export function phaseBadge(r: Receipt): HTMLElement {
  if (r.phase === "settled" && r.failing.length === 0) {
    return h("span", { class: "badge verified" }, checkIcon(13), "settled · verified");
  }
  if (r.phase === "settled") return h("span", { class: "badge bad" }, "settled · check fails");
  if (r.phase === "voided") return h("span", { class: "badge warn" }, "voided");
  if (r.phase === "stuck") return h("span", { class: "badge bad" }, "timed out · voidable");
  return h("span", { class: "badge neutral" }, r.phase.replace(/-/g, " "));
}

export function explorer(addr: string, kind: "address" | "tx" = "address") {
  return `https://explorer.solana.com/${kind}/${addr}?cluster=devnet`;
}

export const shareUrl = (path: string) => `${location.origin}${path}`;
