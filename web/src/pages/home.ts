import { h } from "../dom";
import { liveStats } from "../state";
import { short } from "../dom";
import { phaseBadge } from "./common";

interface BenchAttack { category: string; area: string }
async function benchNumbers() {
  try {
    const b = await (await fetch("/bench.json")).json();
    const a: BenchAttack[] = b.attacks ?? [];
    if (!a.length) return null;
    const c = (k: string) => a.filter((x) => x.category === k).length;
    const classes = b.totals?.classes ?? new Set(a.map((x) => x.area)).size;
    return { total: a.length, classes, refused: c("REFUSED"), flagged: c("FLAGGED"), handled: c("HANDLED"), missed: c("MISSED"), watcher: c("NEEDS_WATCHER") };
  } catch { return null; }
}

export async function renderHome(root: HTMLElement) {
  const counters = h("div", { class: "grid c3" }, h("div", { class: "card muted" }, "Reading the chain…"));
  const table = h("div", {}, h("p", { class: "muted" }, "Loading markets…"));
  const bench = h("div", { class: "card stat big" }, h("div", { class: "l" }, "Loading the attack bench…"));

  root.append(
    h("h1", {}, "Resolution receipts"),
    h("p", { class: "lead" }, "Make a prediction market whose rules are locked on-chain before it starts. When it settles you get a receipt that anyone can recompute: from the chain, in the browser or with one command."),
    h("div", { class: "row" }, h("a", { class: "btn big", href: "/create", "data-link": true, id: "cta-create" }, "Create a market, get a receipt"), h("a", { class: "btn ghost big", href: "/status", "data-link": true }, "Keeper status"), h("a", { class: "btn ghost big", href: "/check", "data-link": true }, "Check Polymarket / Kalshi")),
    h("div", { class: "callout", style: "margin-top:12px" }, h("strong", {}, "No devnet SOL? Try the no-funds path: "), "open a ", h("a", { href: "/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr", "data-link": true }, "real Solflare + Railway settled receipt"), ", a ", h("a", { href: "/receipt/8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ", "data-link": true }, "voided + LP-returned receipt"), ", or the ", h("a", { href: "/bench", "data-link": true }, "103-variant local LiteSVM bench"), " — no wallet or funds needed."),
    h("h2", {}, "The measured number"), bench,
    h("h2", {}, "Live from devnet"), counters,
    h("h2", {}, "How a receipt works"),
    h("div", { class: "grid c2" },
      h("div", { class: "card" }, h("strong", {}, "1. Commit"), h("p", { class: "small" }, "You pick an asset, a threshold and a time. The rules text and its sources are hashed and stored on-chain before the event, and the pm-AMM market is handed to a program PDA, so not even you can resolve it by hand.")),
      h("div", { class: "card" }, h("strong", {}, "2. Trade"), h("p", { class: "small" }, "Anyone trades YES and NO on the PREDICT pm-AMM through a shareable link.")),
      h("div", { class: "card" }, h("strong", {}, "3. Settle"), h("p", { class: "small" }, "A keeper submits the first Pyth price update after the event and finalizes. The earliest update anyone submitted wins, and a later one is refused.")),
      h("div", { class: "card" }, h("strong", {}, "4. Recompute"), h("p", { class: "small" }, "The receipt page rebuilds the rules from the chain, re-hashes them, and recomputes the outcome from the Pyth update. Every line says how to check it yourself."))),
    h("h2", {}, "What this does that a price market does not"),
    h("div", { class: "card" }, h("p", {}, "A price market is judged by its prices and its liquidity. A receipt is judged by whether its resolution can be checked afterwards. Every market made here commits its rules and sources as hashes on-chain before the event, hands the pm-AMM authority to a program no person controls, settles from the earliest valid oracle update anyone submitted, and ends with a receipt you recompute yourself. We also publish how it fails: a scripted bench of settlement attacks (including the ones that need a watcher), a demonstrated attack on our own settlement rule, a market left stuck on purpose, and a risk score that we validated and that did not work."),
      h("p", { class: "small muted" }, "This compares us with the generic design of an hourly price market. It is not a survey of competitors, and each claim above is something you can check.")),
    h("div", { class: "callout" }, h("strong", {}, "What this does not do. "), "Settlement needs at least one honest watcher to submit the first in-window update (a Railway keeper does, but we do not promise uptime). If nobody settles in time, anyone can void the market after the timeout so LPs can reclaim matched liquidity, while single-side YES or NO holders may be unable to recover their funds in third-party pm-AMM. The Resolution Trust program's upgrade authority is permanently frozen on devnet, but it runs with mock USDC and is unaudited."),
    h("h2", {}, "Markets"), table,
  );

  benchNumbers().then((b) => {
    bench.replaceChildren(...(b
      ? [h("div", { class: "n" }, `${b.refused} of ${b.total}`), h("div", { class: "l" }, `scripted settlement attack variants across ${b.classes} distinct classes refused by the program (local LiteSVM)`),
         h("div", { class: "small", style: "margin-top:8px" }, `${b.flagged} more are caught by recomputation; ${b.handled} controls behave as designed; `, h("strong", {}, `${b.missed} missed and ${b.watcher} depend on a watcher`), ". ", h("a", { href: "/bench", "data-link": true }, "See every attack, including the ones that get through."))]
      : [h("div", { class: "l" }, "The attack bench result is not published yet.")]));
  });

  try {
    const { stats, receipts } = await liveStats();
    counters.replaceChildren(
      h("div", { class: "card stat" }, h("div", { class: "n", id: "stat-created" }, stats.created), h("div", { class: "l" }, "markets created"), h("div", { class: "small muted" }, `${stats.earliestWins} earliest-wins, ${stats.legacy} created before it`)),
      h("div", { class: "card stat" }, h("div", { class: "n", id: "stat-keeper" }, stats.settledByKeeper), h("div", { class: "l" }, "settled by the keeper"), h("div", { class: "small muted" }, `${stats.settled} settled in all; ${stats.settledByBuilder} by the builder wallet`)),
      h("div", { class: "card stat" }, h("div", { class: "n", id: "stat-mismatch" }, stats.mismatches), h("div", { class: "l" }, "mismatches"), h("div", { class: "small muted" }, `settled/voided outcomes that disagree with the rule, of ${stats.settled + stats.voided} checked; ${stats.voided} voided, ${stats.stuck} awaiting void`)),
    );
    table.replaceChildren(h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Market"), h("th", {}, "Rule"), h("th", {}, "State"), h("th", {}, "Outcome"), h("th", {}, ""))),
      h("tbody", {}, ...[...receipts].reverse().map((r) => h("tr", {},
        h("td", {}, h("a", { href: `/market/${r.market}`, "data-link": true }, r.name.length > 44 ? r.name.slice(0, 44) + "…" : r.name), h("div", { class: "small muted" }, short(r.market))),
        h("td", {}, r.flow === "earliest-wins" ? "earliest wins" : "legacy"), h("td", {}, phaseBadge(r)),
        h("td", {}, r.settled ? `${r.settled.outcome}${r.failing.length ? " (check fails)" : ""}` : r.voided ? "VOID" : "—"),
        h("td", {}, h("a", { href: `/receipt/${r.market}`, "data-link": true }, "receipt")))))));
  } catch (e) { counters.replaceChildren(h("div", { class: "callout bad" }, `Could not read devnet: ${(e as Error).message}`)); table.replaceChildren(); }
}
