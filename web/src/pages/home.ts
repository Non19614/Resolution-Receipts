import { h, short } from "../dom";
import { liveStats } from "../state";
import {
  FEATURED_SETTLED_RECEIPT,
  FEATURED_VOIDED_RECEIPT,
  arrowRightIcon,
  emptyState,
  folioStamp,
  humanError,
  lifecycleStepper,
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
  const counters = h("div", {}, skeletonCard("Reading live Solana devnet counters…", 2));
  const table = h("div", {}, skeletonCard("Loading on-chain devnet register…", 3));
  const bench = h("div", {}, skeletonCard("Loading local LiteSVM attack bench…", 2));

  root.append(
    h(
      "section",
      { class: "hero-grid" },
      h(
        "div",
        { class: "rise" },
        h("p", { class: "eyebrow" }, "Solana Devnet · PREDICT pm-AMM · Frozen Program Authority: none"),
        h("h1", { class: "hero-title" }, "Every market settles by its rule, ", h("em", {}, "recomputable by anyone.")),
        h(
          "p",
          { class: "lead" },
          "Commit the Pyth price rule and SHA-256 hash on Solana before the event. Settle from the earliest valid update with zero creator or admin override.",
        ),
        h(
          "div",
          { class: "row" },
          h(
            "a",
            { class: "btn big", href: `/receipt/${FEATURED_SETTLED_RECEIPT}`, "data-link": true, id: "cta-try-no-wallet" },
            "Try without a wallet",
            arrowRightIcon(16),
          ),
          h("a", { class: "btn big ghost", href: "/create", "data-link": true, id: "cta-create" }, "Create a market"),
        ),
        h(
          "p",
          { class: "small muted", style: "margin:14px 0 0" },
          "Zero wallet or SOL needed: ",
          h("a", { href: `/receipt/${FEATURED_SETTLED_RECEIPT}`, "data-link": true }, "settled Solflare receipt"),
          " · ",
          h("a", { href: `/receipt/${FEATURED_VOIDED_RECEIPT}`, "data-link": true }, "voided LP-return receipt"),
          " · ",
          h("a", { href: "/status", "data-link": true }, "keeper heartbeat"),
        ),
      ),

      h(
        "a",
        {
          class: "folio rise",
          href: `/receipt/${FEATURED_SETTLED_RECEIPT}`,
          "data-link": true,
          style: "display:block;text-decoration:none;color:inherit;margin:0",
          "aria-label": "Inspect featured settled receipt D1s6Mbed",
        },
        h("div", { class: "spread", style: "margin-bottom:4px" },
          h("span", { class: "eyebrow", style: "margin:0" }, "Settlement Receipt"),
          h("span", { class: "folio-serial", style: "margin:0" }, "FOLIO · SLOT 530265952"),
        ),
        h("div", { style: "font:500 22px/1.2 var(--rt-serif);margin-bottom:8px" }, "Will SOL/USD exceed $61.79 at 23:16 UTC?"),
        h(
          "dl",
          { class: "kv" },
          h("dt", {}, "Outcome"),
          h("dd", { class: "mono", style: "font-weight:600;color:var(--rt-ok)" }, "NO · Pyth $60.9116"),
          h("dt", {}, "Rules SHA-256"),
          h("dd", { class: "mono small hash-seal" }, "0da36a61965d9f71c4a82e0b…"),
          h("dt", {}, "Authority"),
          h("dd", { class: "mono small" }, "Frozen (Authority: none)"),
        ),
        h("hr", { class: "folio-tear" }),
        h(
          "div",
          { class: "spread", style: "align-items:center" },
          h("span", { class: "small muted mono" }, "8 of 8 browser checks pass"),
          folioStamp("VERIFIED · NO", "ok"),
        ),
      ),
    ),

    lifecycleStepper("receipt", { preview: true }),

    h("h2", {}, "The measured number"),
    bench,

    h("h2", {}, "Live from Solana devnet"),
    counters,

    h("h2", {}, "How a resolution receipt works"),
    h(
      "div",
      { class: "grid c2" },
      h("div", { class: "card" }, h("div", { class: "eyebrow", style: "margin-bottom:6px" }, "Step 01 · Commit"), h("h3", {}, "Lock the rule before the event"), h("p", { class: "small muted", style: "margin:0" }, "Pick a Pyth asset, strike, and UTC time. The exact rules text and sources are SHA-256 hashed on-chain, and pm-AMM resolution authority is locked to our frozen program PDA.")),
      h("div", { class: "card" }, h("div", { class: "eyebrow", style: "margin-bottom:6px" }, "Step 02 · Trade"), h("h3", {}, "Price YES and NO on pm-AMM"), h("p", { class: "small muted", style: "margin:0" }, "Share the market URL so anyone can buy or sell YES and NO on PREDICT pm-AMM, claim winnings after settlement, or redeem matched pairs anytime.")),
      h("div", { class: "card" }, h("div", { class: "eyebrow", style: "margin-bottom:6px" }, "Step 03 · Settle"), h("h3", {}, "Earliest in-window Pyth update wins"), h("p", { class: "small muted", style: "margin:0" }, "A permissionless keeper submits the earliest valid in-window update and finalizes after 60 s. If no update lands in time, anyone can void the market so LPs reclaim matched liquidity.")),
      h("div", { class: "card" }, h("div", { class: "eyebrow", style: "margin-bottom:6px" }, "Step 04 · Audit"), h("h3", {}, "Recompute without trusting us"), h("p", { class: "small muted", style: "margin:0" }, "Open the receipt in your browser or run one keyless CLI command to re-derive both SHA-256 hashes from on-chain parameters and verify the payout independently.")),
    ),

    h(
      "div",
      { class: "callout" },
      h("strong", {}, "Known limitations: "),
      "Solana devnet only with mock USDC (",
      h("code", {}, "mUSDC"),
      "); neither Resolution Trust nor pm-AMM is audited. Earliest-wins settlement assumes at least one honest watcher submits the first in-window update (our Railway keeper runs continuously with no SLA). On a voided market, only LP matched YES+NO pairs return via pm-AMM; single-side trader shares may be unrecoverable.",
    ),

    h("h2", {}, "On-chain market register"),
    table,
  );

  benchNumbers().then((b) => {
    bench.replaceChildren(
      b
        ? h(
            "div",
            { class: "folio rise" },
            h(
              "div",
              { class: "spread" },
              h(
                "div",
                {},
                h("div", { class: "stat-n ok" }, `${b.refused} of ${b.total}`),
                h("div", { style: "margin-top:4px;font-weight:500" }, `scripted settlement attack variants across ${b.classes} distinct classes refused by the program (local LiteSVM)`),
              ),
              h("a", { class: "btn small ghost", href: "/bench", "data-link": true }, "Inspect all 103 variants", arrowRightIcon(14)),
            ),
            h("div", { class: "bar-track" }, h("span", { class: "bar-fill ok", style: `width:${((b.refused + b.flagged) / b.total) * 100}%` })),
            h(
              "div",
              { class: "small muted", style: "margin-top:10px" },
              `${b.flagged} flagged by recomputation · ${b.handled} controls handled as designed · `,
              h("strong", { style: "color:var(--rt-bad)" }, `${b.missed} missed and ${b.watcher} need a watcher`),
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
        { class: "stat-strip rise" },
        h("div", { class: "stat-cell" }, h("div", { class: "stat-n", id: "stat-created" }, stats.created), h("div", { class: "stat-l" }, "Markets created"), h("div", { class: "stat-sub" }, `${stats.earliestWins} earliest-wins · ${stats.legacy} legacy`)),
        h("div", { class: "stat-cell" }, h("div", { class: "stat-n ok", id: "stat-keeper" }, stats.settledByKeeper), h("div", { class: "stat-l" }, "Settled by keepers"), h("div", { class: "stat-sub" }, `${stats.settled} settled total · ${stats.settledByBuilder} by builder wallet`)),
        h("div", { class: "stat-cell" }, h("div", { class: `stat-n ${stats.mismatches > 0 ? "bad" : "ok"}`, id: "stat-mismatch" }, stats.mismatches), h("div", { class: "stat-l" }, "Mismatches"), h("div", { class: "stat-sub" }, `of ${stats.settled + stats.voided} checked · ${stats.voided} voided · ${stats.stuck} awaiting void`)),
      ),
    );
    if (!receipts.length) {
      table.replaceChildren(emptyState("No markets on devnet yet", "Create the first self-settling market to see it listed here.", h("a", { class: "btn", href: "/create", "data-link": true }, "Create a market")));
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
                  h("a", { href: `/market/${r.market}`, "data-link": true, style: "font-weight:600;color:var(--rt-ink)" }, r.name.length > 48 ? r.name.slice(0, 48) + "…" : r.name),
                  h("div", { class: "small muted mono" }, short(r.market)),
                ),
                h("td", { "data-label": "Rule", class: "muted" }, r.flow === "earliest-wins" ? "earliest wins" : "legacy"),
                h("td", { "data-label": "State" }, phaseBadge(r)),
                h("td", { "data-label": "Outcome", class: "mono" }, r.settled ? `${r.settled.outcome}${r.failing.length ? " (check fails)" : ""}` : r.voided ? "VOID" : "—"),
                h("td", { "data-label": "Audit" }, h("a", { class: "btn small ghost", href: `/receipt/${r.market}`, "data-link": true }, "Receipt")),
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
