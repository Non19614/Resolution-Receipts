import { h } from "../dom";

const NOTES: Record<string, string> = {
  REFUSED: "the program rejected it with the expected error", FLAGGED: "accepted or impossible to prevent on-chain, but caught by recomputation",
  HANDLED: "a legitimate or boundary action, correctly accepted (a control)", NEEDS_WATCHER: "the result depends on an honest party submitting",
  MISSED: "the attack worked and nothing in the program or the recomputation detects it",
};
const BADGE: Record<string, string> = { REFUSED: "ok", FLAGGED: "verified", HANDLED: "neutral", NEEDS_WATCHER: "warn", MISSED: "bad" };

interface Attack { id: string; name: string; area: string; category: string; description?: string; expected?: string; observed?: string }

export async function renderBench(root: HTMLElement) {
  let b: { attacks?: Attack[]; fixtures?: Record<string, string> } = {};
  try { b = await (await fetch("/bench.json")).json(); } catch { /* handled below */ }
  const a = b.attacks ?? [];
  root.append(h("h1", {}, "Settlement attack bench (local LiteSVM)"),
    h("p", { class: "lead" }, `${a.length} scripted variants across ${new Set(a.map((x) => x.area)).size} distinct attack classes against the real compiled binaries inside local LiteSVM. Reproducible offline with no keys: `, h("code", {}, "npm run bench"), "."));
  if (!a.length) { root.append(h("div", { class: "callout" }, "The bench result is not published yet.")); return; }
  const count = (k: string) => a.filter((x) => x.category === k).length;
  root.append(
    h("div", { class: "grid c3" }, ...["REFUSED", "FLAGGED", "HANDLED", "NEEDS_WATCHER", "MISSED"].map((k) => h("div", { class: "card stat" }, h("div", { class: "n", id: `bench-${k}` }, count(k)), h("div", { class: "l" }, k.replace("_", " ").toLowerCase()), h("div", { class: "small muted" }, NOTES[k])))),
    h("div", { class: "callout bad" }, h("strong", {}, `${count("MISSED")} attacks get through. `), "They are listed in red below. The program never decides which Pyth update to trust beyond the earliest one it was shown, so an attacker can win when no honest watcher submits the first update, and nothing detects it afterwards. A market nobody settles stays stuck. Older markets using the legacy rule let the settler choose the price."),
    h("div", { class: "callout" }, h("strong", {}, "Limits of the bench. "), "It tests this program's own checks inside a VM, with fabricated Pyth accounts: it cannot test Pyth's or Wormhole's signature verification, the devnet network, this website, or the keeper process. pm-AMM runs from its real binary."),
    h("p", { class: "small muted" }, "Binaries checked by hash before every run: ", ...Object.entries(b.fixtures ?? {}).map(([k, v]) => h("span", {}, h("code", {}, k), " ", h("code", {}, v.slice(0, 10) + "…"), " "))),
    h("table", { id: "bench-table" }, h("thead", {}, h("tr", {}, h("th", {}, "Id"), h("th", {}, "Attack"), h("th", {}, "Result"), h("th", {}, "What happened"))),
      h("tbody", {}, ...[...a].sort((x, y) => (x.category === "MISSED" ? -2 : x.category === "NEEDS_WATCHER" ? -1 : 0) - (y.category === "MISSED" ? -2 : y.category === "NEEDS_WATCHER" ? -1 : 0)).map((x) => h("tr", {},
        h("td", {}, x.id), h("td", {}, h("strong", {}, x.name), h("div", { class: "small muted" }, x.area)), h("td", {}, h("span", { class: `badge ${BADGE[x.category] ?? "neutral"}` }, x.category.replace("_", " "))), h("td", { class: "small" }, x.observed ?? x.description ?? ""))))));
}
