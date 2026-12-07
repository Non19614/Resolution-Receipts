import { h, short } from "../dom";
import { liveStats } from "../state";
import {
  FEATURED_SETTLED_RECEIPT,
  FEATURED_VOIDED_RECEIPT,
  arrowRightIcon,
  emptyState,
  humanError,
  lifecycleStepper,
  skeletonCard,
  skeletonGrid,
} from "../ui";
import { phaseBadge } from "./common";

interface BenchAttack { category: string; area: string }
async function benchNumbers() {
  try {
    const b = await (await fetch("/bench.json")).json();
    const a: BenchAttack[] = b.attacks ?? [];
    if (!a.length) return null;
    const c = (k: string) => a.filter((x) => x.category === k).length;
    const classes = b.totals?.classes ?? new Set(a.map((x) => x.area)).size;
    return {
      total: a.length,
      classes,
      refused: c("REFUSED"),
      flagged: c("FLAGGED"),
      handled: c("HANDLED"),
      missed: c("MISSED"),
      watcher: c("NEEDS_WATCHER"),
    };
  } catch {
    return null;
  }
}

export async function renderHome(root: HTMLElement) {
  const counters = h("div", {}, skeletonGrid(3, "Reading live devnet counters…"));
  const table = h("div", {}, skeletonCard("Loading on-chain markets from Solana devnet…", 3));
  const bench = h("div", {}, skeletonCard("Loading local LiteSVM attack bench…", 2));

  root.append(
    h(
      "section",
      { class: "hero-sheet" },
      h("p", { class: "eyebrow" }, "Solana devnet · PREDICT pm-AMM · Pyth · Frozen upgrade authority"),
      h("h1", { class: "hero-title" }, "A market that settles itself, plus a receipt anyone can recompute."),
      h(
        "p",
        { class: "lead" },
        "Commit the price rule and source hash on-chain before the event, settle from the earliest valid Pyth update, and audit every line independently.",
      ),
      h(
        "div",
        { class: "row", style: "margin-top:4px" },
        h(
          "a",
          { class: "btn big", href: `/receipt/${FEATURED_SETTLED_RECEIPT}`, "data-link": true, id: "cta-try-no-wallet" },
          "Try without a wallet",
          arrowRightIcon(),
        ),
        h("a", { class: "btn big secondary", href: "/create", "data-link": true, id: "cta-create" }, "Create a market"),
        h("a", { class: "btn big ghost", href: "/status", "data-link": true }, "Keeper status"),
      ),
      h(
        "p",
        { class: "small muted", style: "margin:12px 0 0" },
        "No SOL or wallet needed to inspect: ",
        h("a", { href: `/receipt/${FEATURED_SETTLED_RECEIPT}`, "data-link": true }, "settled Solflare receipt"),
        " · ",
        h("a", { href: `/receipt/${FEATURED_VOIDED_RECEIPT}`, "data-link": true }, "voided + LP-returned receipt"),
        " · ",
        h("a", { href: "/bench", "data-link": true }, "103-variant attack bench"),
      ),
      lifecycleStepper("receipt", { preview: true }),
    ),

    h("h2", {}, "The measured number"),
    bench,

    h("h2", {}, "Live from Solana devnet"),
    counters,

    h("h2", {}, "How a receipt works"),
    h(
      "div",
      { class: "grid c2" },
      h("div", { class: "card" }, h("h3", {}, "1. Commit"), h("p", { class: "small muted", style: "margin:0" }, "Pick a Pyth asset, strike, and UTC time. The rules text and sources are SHA-256 hashed on-chain before the event, and pm-AMM resolution authority is locked to our frozen program PDA.")),
      h("div", { class: "card" }, h("h3", {}, "2. Trade"), h("p", { class: "small muted", style: "margin:0" }, "Share the market URL so anyone can buy or sell YES and NO on PREDICT pm-AMM, claim winnings after settlement, or redeem matched pairs anytime.")),
      h("div", { class: "card" }, h("h3", {}, "3. Settle (or void)"), h("p", { class: "small muted", style: "margin:0" }, "A permissionless keeper submits the earliest valid in-window Pyth update and finalizes after a 60 s correction delay. If no update lands in time, anyone can void the market so LPs recover matched liquidity.")),
      h("div", { class: "card" }, h("h3", {}, "4. Recompute"), h("p", { class: "small muted", style: "margin:0" }, "Open the receipt in your browser or run one keyless CLI command to re-derive the hashes from on-chain parameters and verify the outcome without trusting our servers.")),
    ),

    h(
      "div",
      { class: "callout" },
      h("strong", {}, "Honest limits: "),
      "Earliest-wins settlement assumes at least one honest watcher submits the first in-window update (our Railway keeper runs continuously, without an uptime SLA). If a market is voided, only LP matched YES+NO pairs return via pm-AMM; single-side trader shares may be unrecoverable. Upgrade authority is frozen on devnet, but contracts run with mock USDC and are unaudited.",
    ),

    h("h2", {}, "On-chain markets"),
    table,
  );

  benchNumbers().then((b) => {
    bench.replaceChildren(
      b
        ? h(
            "div",
            { class: "card stat big" },
            h("div", { class: "spread" },
              h("div", {},
                h("div", { class: "n" }, `${b.refused} of ${b.total}`),
                h("div", { class: "l", style: "margin-top:4px" }, `scripted settlement attack variants across ${b.classes} distinct classes refused by the program (local LiteSVM)`),
              ),
              h("a", { class: "btn secondary small", href: "/bench", "data-link": true }, "Inspect all 103 variants", arrowRightIcon()),
            ),
            h(
              "div",
              { class: "small muted", style: "margin-top:10px" },
              `${b.flagged} flagged by recomputation · ${b.handled} controls handled as designed · `,
              h("strong", { style: "color:var(--rt-ink)" }, `${b.missed} missed and ${b.watcher} need a watcher`),
              " (listed first in the bench).",
            ),
          )
        : emptyState("Attack bench not published", "Run npm run bench to generate docs/results/bench.json and web/public/bench.json."),
    );
  });

  try {
    const { stats, receipts } = await liveStats();
    counters.replaceChildren(
      h(
        "div",
        { class: "grid c3" },
        h("div", { class: "card stat" }, h("div", { class: "n", id: "stat-created" }, stats.created), h("div", { class: "l" }, "markets created"), h("div", { class: "small muted" }, `${stats.earliestWins} earliest-wins · ${stats.legacy} legacy`)),
        h("div", { class: "card stat" }, h("div", { class: "n", id: "stat-keeper" }, stats.settledByKeeper), h("div", { class: "l" }, "settled by keepers"), h("div", { class: "small muted" }, `${stats.settled} settled total · ${stats.settledByBuilder} by builder wallet`)),
        h("div", { class: "card stat" }, h("div", { class: "n", id: "stat-mismatch" }, stats.mismatches), h("div", { class: "l" }, "mismatches"), h("div", { class: "small muted" }, `of ${stats.settled + stats.voided} checked · ${stats.voided} voided · ${stats.stuck} awaiting void`)),
      ),
    );
    if (!receipts.length) {
      table.replaceChildren(emptyState("No markets on devnet yet", "Create the first self-settling market to see it listed here.", h("a", { class: "btn", href: "/create", "data-link": true }, "Create a market")));
      return;
    }
    table.replaceChildren(
      h(
        "div",
        { class: "table-wrap stack" },
        h(
          "table",
          {},
          h("thead", {}, h("tr", {}, h("th", {}, "Market"), h("th", {}, "Rule"), h("th", {}, "State"), h("th", {}, "Outcome"), h("th", {}, "Audit"))),
          h(
            "tbody",
            {},
            ...[...receipts].reverse().map((r) =>
              h(
                "tr",
                {},
                h(
                  "td",
                  { "data-label": "Market" },
                  h("a", { href: `/market/${r.market}`, "data-link": true, style: "font-weight:600" }, r.name.length > 48 ? r.name.slice(0, 48) + "…" : r.name),
                  h("div", { class: "small muted mono" }, short(r.market)),
                ),
                h("td", { "data-label": "Rule" }, r.flow === "earliest-wins" ? "earliest wins" : "legacy"),
                h("td", { "data-label": "State" }, phaseBadge(r)),
                h("td", { "data-label": "Outcome", class: "mono" }, r.settled ? `${r.settled.outcome}${r.failing.length ? " (check fails)" : ""}` : r.voided ? "VOID" : "—"),
                h("td", { "data-label": "Audit" }, h("a", { class: "btn small secondary", href: `/receipt/${r.market}`, "data-link": true }, "Receipt")),
              ),
            ),
          ),
        ),
      ),
    );
  } catch (e) {
    counters.replaceChildren(h("div", { class: "callout bad" }, humanError(e, "Could not read Solana devnet")));
    table.replaceChildren();
  }
}
