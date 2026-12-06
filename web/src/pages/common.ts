import { code, copyButton, h } from "../dom";
import type { Check, Fact, Receipt } from "../../../src/receipt";

const KIND_TEXT: Record<Fact["kind"], string> = { verified: "verified on chain", stated: "stated by the rules", limit: "known limit" };

/** The Resolution Profile: facts, each with its basis and the command that checks it. No number, no band. */
export function factsTable(facts: Fact[]): HTMLElement {
  return h("table", {},
    h("thead", {}, h("tr", {}, h("th", {}, "Fact"), h("th", {}, "What it is"), h("th", {}, "Basis"), h("th", {}, "Check it yourself"))),
    h("tbody", {}, ...facts.map((f) => h("tr", {},
      h("td", {}, f.label), h("td", {}, f.value),
      h("td", {}, h("span", { class: `badge ${f.kind}` }, KIND_TEXT[f.kind])),
      h("td", {}, f.verify ? h("span", {}, code(f.verify), " ", copyButton(f.verify)) : h("span", { class: "muted small" }, "—"))))));
}

export function checksList(checks: Check[]): HTMLElement {
  return h("div", {}, ...checks.map((c) => h("div", { class: "check" },
    h("span", { class: `badge ${c.ok ? "ok" : "fail"}` }, c.ok ? "PASS" : "FAIL"),
    h("div", {}, h("strong", {}, c.label), h("div", { class: "small muted" }, c.detail), h("div", { class: "small" }, "Recompute: ", code(c.verify), " ", copyButton(c.verify))))));
}

export const phaseBadge = (r: Receipt) => h("span", { class: `badge ${r.phase === "settled" ? "ok" : r.phase === "voided" ? "warn" : r.phase === "stuck" ? "bad" : "neutral"}` }, r.phase.replace(/-/g, " "));

export function explorer(addr: string, kind: "address" | "tx" = "address") { return `https://explorer.solana.com/${kind}/${addr}?cluster=devnet`; }
export const shareUrl = (path: string) => `${location.origin}${path}`;
