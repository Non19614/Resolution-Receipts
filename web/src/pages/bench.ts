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
const BAR: Record<string, string> = {
  REFUSED: "ok",
  FLAGGED: "ok",
  HANDLED: "warn",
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
    skeletonCard("Loading committed local LiteSVM bench output (/bench.json)…", 3),
  );

  let b: { attacks?: Attack[]; fixtures?: Record<string, string> } = {};
  try { b = await (await fetch("/bench.json")).json(); } catch { /* handled below */ }
  const a = b.attacks ?? [];
  root.replaceChildren();

  root.append(
    h("p", { class: "eyebrow" }, "Offline local LiteSVM · Real compiled binaries"),
    h("h1", {}, "Settlement ", h("em", {}, "attack bench")),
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
      ...["REFUSED", "FLAGGED", "HANDLED", "NEEDS_WATCHER", "MISSED"].map((k) => {
        const n = count(k);
        const pct = Math.max(4, (n / a.length) * 100);
        return h(
          "div",
          { class: "card rise", style: "margin:0;padding:16px 18px" },
          h("div", { class: `stat-n ${k === "REFUSED" || k === "FLAGGED" ? "ok" : k === "MISSED" ? "bad" : ""}`, id: `bench-${k}` }, n),
          h("div", { class: "stat-l" }, k.replace("_", " ").toLowerCase()),
          h("div", { class: "bar-track" }, h("span", { class: `bar-fill ${BAR[k]}`, style: `width:${pct}%` })),
          h("div", { class: "stat-sub", style: "margin-top:8px" }, NOTES[k]),
        );
      }),
    ),
    h(
      "div",
      { class: "callout bad rise" },
      h("strong", {}, `${count("MISSED")} attacks get through, and ${count("NEEDS_WATCHER")} depend on an honest watcher. `),
      "They are listed first in the table below. The program only compares updates it is actually shown: if no honest watcher submits the earliest update, an attacker can settle from a later one and post-settlement checks cannot detect it (N01). Operationally, the honest watcher is our live Railway keeper (wallet ",
      h("code", {}, "HN94h9hW…"),
      ", settling SOL/USD, BTC/USD, ETH/USD, and XAU/USD on devnet — see ",
      h("a", { href: "/status", "data-link": true }, "Keeper status"),
      "); it carries no uptime SLA, and N01 remains a structural property of on-chain earliest-wins. Markets with no submitted update stay stuck until voided; pre-M2 legacy markets let the settler choose among in-window prices.",
    ),
    h(
      "div",
      { class: "callout rise" },
      h("strong", {}, "Bench provenance & limits: "),
      "Zero accounts are cloned from mainnet. Runs real compiled ",
      h("code", {}, "resolution_trust.so"),
      " plus devnet-dumped ",
      h("code", {}, "pm_amm.so"),
      " and ",
      h("code", {}, "mpl_token_metadata.so"),
      " inside local LiteSVM with synthetic Pyth accounts (",
      h("code", {}, "setAccount"),
      "). Does not test Pyth/Wormhole signature verification, devnet RPC, this UI, or the Railway keeper.",
    ),
    h(
      "div",
      { class: "tile small muted", style: "margin:14px 0" },
      "Fixture SHA-256 hashes verified before every run: ",
      ...Object.entries(b.fixtures ?? {}).map(([k, v]) => h("span", { style: "margin-right:10px;display:inline-block" }, h("code", {}, k), " ", h("code", {}, v.slice(0, 10) + "…"))),
    ),
    h(
      "div",
      { class: "table-wrap stack rise" },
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
                { class: x.category === "MISSED" ? "fail-row" : "" },
                h("td", { "data-label": "ID", class: "mono muted" }, x.id),
                h("td", { "data-label": "Attack" }, h("strong", {}, x.name), h("div", { class: "small muted" }, x.area)),
                h(
                  "td",
                  { "data-label": "Result" },
                  h("span", { class: `badge ${badgeClass}` }, ...(isVerifiedGuard ? [checkIcon(13)] : []), x.category.replace("_", " ")),
                ),
                h("td", { "data-label": "Observed", class: "small muted" }, x.observed ?? x.description ?? ""),
              );
            }),
        ),
      ),
    ),
  );
}
