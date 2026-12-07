import { code, copyButton, h } from "../dom";
import { checkIcon, crossIcon } from "../ui";
import type { Check, Fact, Receipt } from "../../../src/receipt";

const KIND_TEXT: Record<Fact["kind"], string> = {
  verified: "verified on chain",
  stated: "stated by rules",
  limit: "known limit",
};

/** The Resolution Profile: facts, each with its basis and the command that checks it. No number, no band. */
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

/** Vertical proof timeline with animated connector lines and pass/fail circular nodes. */
export function checksList(checks: Check[]): HTMLElement {
  return h(
    "ol",
    { class: "timeline" },
    ...checks.map((c, idx) =>
      h(
        "li",
        { class: "tl-step", style: `animation-delay:${idx * 55}ms` },
        h("div", { class: `tl-icon ${c.ok ? "pass" : "fail"}`, "aria-label": c.ok ? "Pass" : "Fail" }, c.ok ? checkIcon(16) : crossIcon(16)),
        h(
          "div",
          { style: "min-width:0;padding-top:4px" },
          h("div", { class: "row", style: "gap:8px;margin-bottom:4px" },
            h("strong", {}, c.label),
            h("span", { class: `badge ${c.ok ? "ok" : "fail"}` }, c.ok ? "PASS" : "FAIL"),
          ),
          h("div", { class: "small muted" }, c.detail),
          h("div", { class: "row small", style: "margin-top:8px" }, h("span", { class: "muted" }, "Recompute:"), code(c.verify), copyButton(c.verify)),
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
