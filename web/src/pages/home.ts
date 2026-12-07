import { h, short } from "../dom";
import { liveStats } from "../state";
import {
  FEATURED_SETTLED_RECEIPT,
  FEATURED_VOIDED_RECEIPT,
  arrowDownIcon,
  arrowRightIcon,
  emptyState,
  humanError,
  lifecycleCircuit,
  lineReveal,
  skeletonCard,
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
  const slamAmount = h("div", { class: "slam-big" }, "68 / 103");
  const slamNote = h("div", { class: "slam-note" }, "Attack variants refused on-chain in local LiteSVM · 4 missed & 3 watcher-dependent listed first.");
  const counters = h("div", {}, skeletonCard("Reading live Solana devnet counters…", 2));
  const table = h("div", {}, skeletonCard("Loading on-chain devnet markets…", 3));
  const bench = h("div", {}, skeletonCard("Loading local LiteSVM attack bench…", 2));

  root.append(
    h(
      "section",
      { class: "hero-wrap" },
      h(
        "div",
        { class: "hero-panel" },
        h(
          "div",
          {},
          lineReveal(["A market that settles itself,", "plus a receipt anyone", "can recompute."], "h1", "hero-title"),
          h(
            "p",
            { class: "hero-lead" },
            "Commit the price rule and source hash on Solana before the event, settle from the earliest valid Pyth update, and audit every line in your browser.",
          ),
          h(
            "div",
            { class: "row", style: "margin-top:24px" },
            h(
              "a",
              { class: "btn big ink press", href: `/receipt/${FEATURED_SETTLED_RECEIPT}`, "data-link": true, id: "cta-try-no-wallet" },
              "Try without a wallet",
              h("span", { class: "btn-arrow" }, arrowRightIcon(17)),
            ),
            h("a", { class: "btn big ink-outline press", href: "/create", "data-link": true, id: "cta-create" }, "Create a market"),
          ),
          h(
            "p",
            { class: "hero-status" },
            "No SOL needed: ",
            h("a", { href: `/receipt/${FEATURED_SETTLED_RECEIPT}`, "data-link": true }, "settled Solflare receipt"),
            " · ",
            h("a", { href: `/receipt/${FEATURED_VOIDED_RECEIPT}`, "data-link": true }, "voided LP-return receipt"),
            " · ",
            h("a", { href: "/status", "data-link": true }, "keeper heartbeat"),
          ),
        ),
        h(
          "div",
          { class: "hero-visual" },
          h(
            "div",
            { class: "circuit-card" },
            lifecycleCircuit("receipt", { receiptVerified: true, animatePacket: true, compact: true }),
            h(
              "p",
              { class: "circuit-caption" },
              "Upgrade authority permanently frozen (Authority: none). PREDICT pm-AMM resolution authority is locked to our program PDA — no creator or admin can settle by hand.",
            ),
          ),
          h(
            "div",
            { class: "slam-wrap" },
            h(
              "div",
              { class: "slam" },
              h("div", { class: "slam-label" }, "Adversarial proof · Local LiteSVM"),
              slamAmount,
              slamNote,
            ),
          ),
        ),
      ),
      h("a", { class: "scroll-pill press", href: "#live-devnet" }, "Live from devnet", arrowDownIcon(15)),
    ),

    h("h2", { id: "live-devnet" }, "The measured number"),
    bench,

    h("h2", {}, "Live from Solana devnet"),
    counters,

    h(
      "section",
      { class: "sand-panel rise" },
      h("h2", {}, "How a resolution receipt works"),
      h("p", { class: "sand-lead" }, "Every market follows four on-chain stages. Nothing relies on our servers to prove what happened."),
      h(
        "ol",
        { class: "sand-grid" },
        h("li", { class: "sand-item" }, h("h3", {}, "1. Commit"), h("p", {}, "Pick a Pyth asset, strike, and UTC time. The rules text and sources are SHA-256 hashed on-chain before the event, and pm-AMM resolution authority is handed to our frozen program PDA.")),
        h("li", { class: "sand-item" }, h("h3", {}, "2. Trade"), h("p", {}, "Share the link so anyone can buy or sell YES and NO on PREDICT pm-AMM, claim winnings after settlement, or redeem matched YES+NO pairs anytime.")),
        h("li", { class: "sand-item" }, h("h3", {}, "3. Settle (or void)"), h("p", {}, "A permissionless keeper submits the earliest valid in-window Pyth update and finalizes after 60 s. If no update lands in time, anyone can void the market so LPs reclaim matched liquidity.")),
        h("li", { class: "sand-item" }, h("h3", {}, "4. Recompute"), h("p", {}, "Open the receipt in your browser or run one keyless CLI command to re-derive the hashes from on-chain parameters and verify the outcome independently.")),
      ),
    ),

    h(
      "div",
      { class: "callout rise" },
      h("strong", {}, "Honest limits: "),
      "Earliest-wins settlement assumes at least one honest watcher submits the first in-window update (our Railway keeper runs continuously, without an uptime SLA). If a market is voided, only LP matched YES+NO pairs return via pm-AMM; single-side trader shares may be unrecoverable. Upgrade authority is frozen on devnet, but contracts run with mock USDC and are unaudited.",
    ),

    h("h2", {}, "On-chain markets"),
    table,
  );

  benchNumbers().then((b) => {
    if (b) {
      slamAmount.textContent = `${b.refused} / ${b.total}`;
      slamNote.textContent = `Refused on-chain across ${b.classes} attack classes · ${b.flagged} flagged, ${b.missed} missed, ${b.watcher} need a watcher.`;
    }
    bench.replaceChildren(
      b
        ? h(
            "div",
            { class: "card spot rise" },
            h(
              "div",
              { class: "spread" },
              h(
                "div",
                {},
                h("div", { class: "fig-val mint" }, `${b.refused} of ${b.total}`),
                h("div", { style: "margin-top:6px;font-weight:500" }, `scripted settlement attack variants across ${b.classes} distinct classes refused by the program (local LiteSVM)`),
              ),
              h("a", { class: "btn small soft press", href: "/bench", "data-link": true }, "Inspect all 103 variants", arrowRightIcon(15)),
            ),
            h("div", { class: "bar-track", style: "margin-top:16px" }, h("span", { class: "bar-fill mint", style: `width:${((b.refused + b.flagged) / b.total) * 100}%` })),
            h(
              "div",
              { class: "small muted", style: "margin-top:10px" },
              `${b.flagged} flagged by recomputation · ${b.handled} controls handled as designed · `,
              h("strong", { style: "color:var(--rt-coral-fg)" }, `${b.missed} missed and ${b.watcher} depend on a watcher`),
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
        { class: "figures-card spot rise" },
        h(
          "div",
          { class: "figures" },
          h("div", { class: "figure" }, h("div", { class: "fig-label" }, "Markets created"), h("div", { class: "fig-val", id: "stat-created" }, stats.created), h("div", { class: "fig-note" }, `${stats.earliestWins} earliest-wins · ${stats.legacy} legacy`)),
          h("div", { class: "figure" }, h("div", { class: "fig-label" }, "Settled by keepers"), h("div", { class: "fig-val mint", id: "stat-keeper" }, stats.settledByKeeper), h("div", { class: "fig-note" }, `${stats.settled} settled total · ${stats.settledByBuilder} by builder wallet`)),
          h("div", { class: "figure" }, h("div", { class: "fig-label" }, "Mismatches"), h("div", { class: `fig-val ${stats.mismatches > 0 ? "coral" : "mint"}`, id: "stat-mismatch" }, stats.mismatches), h("div", { class: "fig-note" }, `of ${stats.settled + stats.voided} checked · ${stats.voided} voided · ${stats.stuck} awaiting void`)),
        ),
      ),
    );
    if (!receipts.length) {
      table.replaceChildren(emptyState("No markets on devnet yet", "Create the first self-settling market to see it listed here.", h("a", { class: "btn press", href: "/create", "data-link": true }, "Create a market")));
      return;
    }
    table.replaceChildren(
      h(
        "div",
        { class: "table-wrap stack rise" },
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
                  h("a", { href: `/market/${r.market}`, "data-link": true, style: "font-weight:600;color:var(--rt-ink);text-decoration:none" }, r.name.length > 48 ? r.name.slice(0, 48) + "…" : r.name),
                  h("div", { class: "small muted mono" }, short(r.market)),
                ),
                h("td", { "data-label": "Rule", class: "muted" }, r.flow === "earliest-wins" ? "earliest wins" : "legacy"),
                h("td", { "data-label": "State" }, phaseBadge(r)),
                h("td", { "data-label": "Outcome", class: "mono" }, r.settled ? `${r.settled.outcome}${r.failing.length ? " (check fails)" : ""}` : r.voided ? "VOID" : "—"),
                h("td", { "data-label": "Audit" }, h("a", { class: "btn small soft press", href: `/receipt/${r.market}`, "data-link": true }, "Receipt")),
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
