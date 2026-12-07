import { h } from "../dom";
import { checkIcon, emptyState, skeletonCard } from "../ui";

const NOTES: Record<string, string> = {
  REFUSED: "rejected on-chain with the expected error",
  FLAGGED: "caught by off-chain receipt recomputation",
  HANDLED: "legitimate boundary or control accepted as designed",
  NEEDS_WATCHER: "safe only because an honest watcher submitted",
  MISSED: "attack succeeded without program or receipt detection",
};
const BADGE: Record<string, string> = {
  REFUSED: "ok",
  FLAGGED: "verified",
  HANDLED: "neutral",
  NEEDS_WATCHER: "warn",
  MISSED: "bad",
};

interface Attack {
  id: string;
  name: string;
  area: string;
  category: string;
  description?: string;
  expected?: string;
  observed?: string;
}

export async function renderBench(root: HTMLElement) {
  root.append(
    h("p", { class: "eyebrow" }, "Offline adversarial verification · No keys required"),
    h("h1", {}, "Settlement attack bench"),
    skeletonCard("Loading committed LiteSVM bench output (/bench.json)…", 3),
  );

  let b: { attacks?: Attack[]; fixtures?: Record<string, string> } = {};
  try { b = await (await fetch("/bench.json")).json(); } catch { /* handled below */ }
  const a = b.attacks ?? [];
  root.replaceChildren();

  root.append(
    h("p", { class: "eyebrow" }, "Offline local LiteSVM · Real compiled binaries"),
    h("h1", {}, "Settlement attack bench"),
    h(
      "p",
      { class: "lead" },
      `${a.length} scripted variants across ${new Set(a.map((x) => x.area)).size} distinct attack classes against the compiled Solana binaries inside local LiteSVM. Reproducible offline with no keys: `,
      h("code", {}, "npm run bench"),
      ".",
    ),
  );

  if (!a.length) {
    root.append(emptyState("Bench output not found", "Run npm run bench locally to generate docs/results/bench.json and web/public/bench.json."));
    return;
  }

  const count = (k: string) => a.filter((x) => x.category === k).length;
  const order = (cat: string) => (cat === "MISSED" ? -2 : cat === "NEEDS_WATCHER" ? -1 : 0);

  root.append(
    h(
      "div",
      { class: "grid c5" },
      ...["REFUSED", "FLAGGED", "HANDLED", "NEEDS_WATCHER", "MISSED"].map((k) =>
        h(
          "div",
          { class: "card stat", style: "margin:0" },
          h("div", { class: "n", id: `bench-${k}` }, count(k)),
          h("div", { class: "l" }, k.replace("_", " ").toLowerCase()),
          h("div", { class: "small muted" }, NOTES[k]),
        ),
      ),
    ),
    h(
      "div",
      { class: "callout bad" },
      h("strong", {}, `${count("MISSED")} attacks get through, and ${count("NEEDS_WATCHER")} depend on an honest watcher. `),
      "They are listed first in the table below. The program only compares updates it is actually shown: if no honest watcher submits the earliest update, an attacker can settle from a later one and post-settlement checks cannot detect it. Markets with no submitted update stay stuck until voided; pre-M2 legacy markets let the settler choose among in-window prices.",
    ),
    h(
      "div",
      { class: "callout" },
      h("strong", {}, "Limits of this bench: "),
      "It executes the real compiled binaries (",
      h("code", {}, "resolution_trust.so"),
      ", ",
      h("code", {}, "pm_amm.so"),
      ", ",
      h("code", {}, "mpl_token_metadata.so"),
      ") inside local LiteSVM with fabricated Pyth accounts. It does not test Pyth/Wormhole signature verification, devnet RPC reliability, this web UI, or the Railway keeper process.",
    ),
    h(
      "div",
      { class: "tile small muted", style: "margin:12px 0" },
      "Fixture SHA-256 hashes verified before every run: ",
      ...Object.entries(b.fixtures ?? {}).map(([k, v]) => h("span", { style: "margin-right:10px;display:inline-block" }, h("code", {}, k), " ", h("code", {}, v.slice(0, 10) + "…"))),
    ),
    h(
      "div",
      { class: "table-wrap stack" },
      h(
        "table",
        { id: "bench-table" },
        h("thead", {}, h("tr", {}, h("th", {}, "ID"), h("th", {}, "Attack"), h("th", {}, "Result"), h("th", {}, "Observed"))),
        h(
          "tbody",
          {},
          ...[...a]
            .sort((x, y) => order(x.category) - order(y.category))
            .map((x) => {
              const badgeClass = BADGE[x.category] ?? "neutral";
              const isVerifiedGuard = x.category === "REFUSED" || x.category === "FLAGGED";
              return h(
                "tr",
                {},
                h("td", { "data-label": "ID", class: "mono" }, x.id),
                h("td", { "data-label": "Attack" }, h("strong", {}, x.name), h("div", { class: "small muted" }, x.area)),
                h(
                  "td",
                  { "data-label": "Result" },
                  h("span", { class: `badge ${badgeClass}` }, ...(isVerifiedGuard ? [checkIcon(13)] : []), x.category.replace("_", " ")),
                ),
                h("td", { "data-label": "Observed", class: "small" }, x.observed ?? x.description ?? ""),
              );
            }),
        ),
      ),
    ),
  );
}
