import { JUPITER_PREDICTION_API } from "../../../src/constants";
import { scoreWith, SUBSCORE_KEYS, subscoreValues } from "../../../src/scorer";
import type { ScoreInput } from "../../../src/scorer";
import { DATE_RE, VAGUE_PHRASES, hostsOf, type ScoreResultV2 } from "../../../src/scoring/v2";
import type { Fact } from "../../../src/receipt";
import { clear, h, iso } from "../dom";
import { humanError, skeletonCard } from "../ui";
import { factsTable } from "./common";

const FALLBACK = /\b(50-50|50\/50|n\/a|void(ed)?|cancel(l)?ed|if (no|neither)|otherwise)\b/i;
const MACHINE = /(^|\.)(chain\.link|pyth\.network)$/i;
const WHO: Record<string, string> = {
  polymarket: "the UMA optimistic oracle: a proposed answer stands unless disputed, and a dispute goes to a token-holder vote",
  kalshi: "the exchange, under its own rulebook",
};

interface Jup {
  provider: string;
  marketId: string;
  title: string;
  status: string;
  closeTime: number | null;
  resolveAt: number | null;
  rulesPrimary: string;
  rulesSecondary: string;
}

export async function renderCheck(root: HTMLElement) {
  const out = h("div", { id: "check-out" });
  const input = h("input", {
    id: "market-id",
    placeholder: "A Jupiter Prediction market id, e.g. POLY-3215008",
    value: new URLSearchParams(location.search).get("id") ?? "",
    style: "flex:1;min-width:220px",
  });
  const go = async (id: string) => {
    if (!id.trim()) return;
    clear(out);
    out.append(skeletonCard(`Fetching live rules for ${id.trim()} from Jupiter Prediction API…`, 3));
    try {
      const res = await fetch(`${JUPITER_PREDICTION_API}/markets/${encodeURIComponent(id.trim())}`);
      if (!res.ok) throw new Error(res.status === 404 ? "Jupiter does not know that market id." : `Jupiter answered HTTP ${res.status}.`);
      render(out, (await res.json()) as Jup);
    } catch (e) {
      clear(out);
      out.append(h("div", { class: "callout bad" }, humanError(e)));
    }
  };
  const examples = h("div", { class: "row small", style: "margin-top:12px" }, h("span", { class: "muted" }, "Live examples:"));
  fetch(`${JUPITER_PREDICTION_API}/events?limit=6`)
    .then((r) => r.json())
    .then((d) => {
      for (const e of d.data ?? []) {
        const m = e.markets?.[0];
        if (m) {
          examples.append(
            h("button", { class: "btn small secondary", type: "button", onclick: () => { (input as HTMLInputElement).value = m.marketId; go(m.marketId); } }, m.marketId),
          );
        }
      }
    })
    .catch(() => undefined);

  root.append(
    h("p", { class: "eyebrow" }, "External venues · Read-only Resolution Profile"),
    h("h1", {}, "Check a ", h("em", {}, "Polymarket or Kalshi"), " market"),
    h("p", { class: "lead" }, "These markets are not created on Resolution Trust, so there is no on-chain receipt. We summarize their rules as verifiable facts."),
    h(
      "div",
      { class: "folio rise" },
      h("div", { class: "folio-serial" }, "EXTERNAL RULE INSPECTOR"),
      h("div", { class: "row" }, input, h("button", { class: "btn", id: "check-go", type: "button", onclick: () => go((input as HTMLInputElement).value) }, "Inspect rules")),
      examples,
    ),
    out,
  );
  if ((input as HTMLInputElement).value) go((input as HTMLInputElement).value);
}

function render(out: HTMLElement, m: Jup) {
  clear(out);
  const rules = [m.rulesPrimary, m.rulesSecondary].filter(Boolean).join("\n\n");
  const hosts = hostsOf(rules), hits = VAGUE_PHRASES.filter((p) => p.re.test(rules));
  const facts: Fact[] = [
    { id: "who", label: "Who decides the outcome", value: WHO[m.provider] ?? `unknown for venue "${m.provider}"`, kind: "stated" },
    { id: "close", label: "Closes", value: m.closeTime ? iso(m.closeTime) : "not stated", kind: "stated" },
    { id: "date", label: "A calendar date appears in the rules", value: DATE_RE.test(rules) ? "yes" : "no", kind: "stated" },
    { id: "sources", label: "Sources the rules name", value: hosts.length ? hosts.join(", ") : "none", kind: "stated" },
    { id: "machine", label: "A machine-readable oracle is named (Chainlink, Pyth)", value: hosts.some((x) => MACHINE.test(x)) ? "yes" : "no", kind: "stated" },
    { id: "fallback", label: "The rules say what happens if the event cannot be decided", value: FALLBACK.test(rules) ? "yes" : "no", kind: "stated" },
    { id: "vague", label: "Wording that leaves room for judgement", value: hits.length ? hits.map((p) => `“${p.re.source.replace(/\\b|\(\?:|\)/g, "")}” (${p.reason})`).join("; ") : "none of the phrases we look for", kind: "stated" },
    { id: "length", label: "Length of the rules text", value: `${rules.length} characters`, kind: "stated" },
    { id: "blind", label: "What we cannot see", value: "the votes, the voters, the stakes, or whether the event is the kind that people argue about afterwards", kind: "limit" },
    { id: "receipt", label: "A receipt for this market", value: "none: it was not created through Resolution Trust, so its rules were not committed on-chain by us and we cannot recompute its settlement", kind: "limit" },
  ];
  const input: ScoreInput = { subject: `jup:${m.marketId}`, venue: m.provider, title: m.title, rules, status: m.status, closeTime: m.closeTime, resolveAt: m.resolveAt, observedAt: Math.floor(Date.now() / 1000) };
  let panel: HTMLElement;
  try {
    const r = scoreWith(2, input) as ScoreResultV2;
    const vals = subscoreValues(r);
    panel = h(
      "div",
      { class: "card rise", id: "wording-panel" },
      h("div", { class: "row" }, h("h3", { style: "margin:0" }, "Wording panel"), h("span", { class: "badge limit" }, "describes the text; has not been shown to predict disputes")),
      h(
        "div",
        { class: "callout" },
        h("strong", {}, "Read this first. "),
        "This is the old composite score, kept only to describe the wording. We tested it on held-out past Polymarket markets: it flagged 53% of the markets that were later disputed and 41% of the ones that were not (AUC 0.54, a coin flip is 0.50), it did no better than a keyword check, and two added sentences can lower it for any market. It is not evidence that a market is safe or risky.",
      ),
      m.provider === "kalshi"
        ? h("div", { class: "callout bad", id: "kalshi-warning" }, h("strong", {}, "Kalshi: not validated. "), "No Kalshi dispute data exists to test against, and the cut-off flagged every Kalshi market we tried. The number below means nothing for Kalshi.")
        : null,
      h(
        "div",
        { class: "row", style: "margin-top:8px" },
        h("span", { class: "stat-n" }, `${r.score}`),
        h("span", { class: "small muted" }, "wording score (0–100) ·"),
        ...SUBSCORE_KEYS.map((k, i) => h("span", { class: "small muted mono" }, `${k}:${vals[i] === null ? "n/a" : vals[i]}`)),
      ),
      h("p", { class: "small muted", style: "margin:10px 0 0" }, "Unavailable parts are excluded, not guessed; method and validation are published in docs/method.md and docs/validation.md."),
    );
  } catch (e) {
    panel = h("div", { class: "callout" }, humanError(e, "The wording panel could not be computed"));
  }
  out.append(
    h("h2", {}, m.title),
    h("p", { class: "muted small mono" }, `${m.provider} · ${m.marketId} · ${m.status}`),
    h("h3", {}, "Resolution Profile"),
    factsTable(facts),
    h("h3", {}, "Published rules text"),
    h("pre", {}, rules),
    panel,
  );
}
