/**
 * Resolution receipt and Resolution Profile of one market: a list of FACTS (what the chain and the committed rules say, each marked as
 * verified on chain, stated by the rules, or a known limit) and CHECKS (things anyone can recompute, each with the command that does it).
 * Pure: data in, structure out. No composite score anywhere. Shared by the CLI and the browser.
 */
import { SOL_USD_FEED_ID } from "./constants";
import { authorityPda } from "./pdas";
import type { RtMarket } from "./read";
import { FINALIZE_DELAY_SECS, VOID_DELAY_SECS, evaluateRule, rulesHash, sourcesHash, strikeString, type PriceRuleParams, type RulesVersion } from "./rules";
import { checkSettlement, checkVoid, sideName } from "./settle";

export type Phase = "before-event" | "window-open" | "awaiting-finalize" | "finalizable" | "settled" | "voided" | "stuck";
export interface Fact { id: string; label: string; value: string; kind: "verified" | "stated" | "limit"; verify?: string }
export interface Check { id: string; group: "commitment" | "authority" | "settlement"; label: string; ok: boolean; detail: string; verify: string }
export interface Wallet { pubkey: string; label: string }
export interface Receipt {
  market: string;
  name: string;
  flow: "earliest-wins" | "legacy";
  phase: Phase;
  phaseText: string;
  rule: PriceRuleParams;
  question: string;
  facts: Fact[];
  checks: Check[];
  settled: null | { outcome: "YES" | "NO"; price: string; publishTime: number; settler: string; settlerKind: "keeper" | "builder" | "other" };
  voided: null | { settler: string; settlerKind: "keeper" | "builder" | "other"; slot: number };
  failing: string[];
}

const hex = (a: ArrayLike<number>) => Buffer.from(Array.from(a)).toString("hex");
const iso = (t: number) => new Date(t * 1000).toISOString().replace(".000Z", "Z");
const FEED_NAMES: Record<string, string> = { [SOL_USD_FEED_ID]: "SOL/USD" };
const priceString = (price: bigint, expo: number) => (Number(price) * 10 ** expo).toFixed(Math.min(8, Math.max(2, -expo > 4 ? 4 : -expo)));

export interface ReceiptContext {
  now: number;
  /** upgrade authority of the program, or null if frozen; undefined if not read */
  upgradeAuthority?: string | null;
  keepers: Wallet[];
  builder?: Wallet;
  /** names of the program's instructions, from its IDL */
  instructions: string[];
}

export function buildReceipt(m: RtMarket, ctx: ReceiptContext): Receipt {
  const r = m.record, pm = m.pm, ev = m.evidence;
  const key = m.pmMarket.toBase58();
  const feedId = hex(r.feedId);
  const rule: PriceRuleParams = { feedId, feedName: FEED_NAMES[feedId] ?? "unknown feed", strike: BigInt(r.strike.toString()), strikeExpo: r.strikeExpo, endTs: Number(r.endTs.toString()), windowSecs: r.windowSecs, maxConfBps: r.maxConfBps };
  const flow = ev ? "earliest-wins" : "legacy";
  const version: RulesVersion = ev ? 2 : 1;
  const windowEnd = rule.endTs + rule.windowSecs;
  const finalizeAt = windowEnd + FINALIZE_DELAY_SECS;
  const best = ev ? Number(ev.bestPublishTime.toString()) : 0;
  const committedTs = Number(r.committedTs.toString());
  const strike = strikeString(rule.strike, rule.strikeExpo);
  const question = `Will ${rule.feedName} be above $${strike} at ${iso(rule.endTs)}?`;

  // ---- phase
  const voidAt = windowEnd + VOID_DELAY_SECS;
  let phase: Phase, phaseText: string;
  if (r.outcome === 1 || r.outcome === 2) { phase = "settled"; phaseText = "Settled."; }
  else if (r.outcome === 3) { phase = "voided"; phaseText = "Voided on-chain after the settlement window passed with no valid Pyth update. pm-AMM cannot resolve to YES or NO; LPs can reclaim matched liquidity."; }
  else if (ctx.now < rule.endTs) { phase = "before-event"; phaseText = `The event is in ${rule.endTs - ctx.now}s.`; }
  else if (ctx.now <= windowEnd + 5) { phase = "window-open"; phaseText = `The settlement window is open until ${iso(windowEnd)}: a watcher must submit the first in-window Pyth update.`; }
  else if (ev && best !== 0) { phase = ctx.now >= finalizeAt ? "finalizable" : "awaiting-finalize"; phaseText = ctx.now >= finalizeAt ? "An update was recorded; anyone can finalize now." : `An update was recorded; finalization opens in ${finalizeAt - ctx.now}s.`; }
  else if (ctx.now < voidAt) { phase = "stuck"; phaseText = `The settlement window closed with no valid in-window update; voiding opens in ${voidAt - ctx.now}s.`; }
  else { phase = "stuck"; phaseText = ev ? "The window passed and nobody submitted an in-window update. Anyone can void this market now (void_market) and LPs can reclaim matched liquidity. Before voiding, an archived signed Pyth update from inside the window could still settle it (requires Pyth Hermes history, which needs a key)." : "Legacy market: the window passed and nobody settled it. Anyone can void this market now (void_market) and LPs can reclaim matched liquidity. Before voiding, an archived signed Pyth update from inside the window could still settle it (requires Pyth Hermes history, which needs a key)."; }

  // ---- checks (everything here is recomputable from chain data)
  const checks: Check[] = [];
  const add = (c: Check) => checks.push(c);
  const secondsBefore = rule.endTs - committedTs;
  add({ id: "committed-before-event", group: "commitment", label: "The rules were committed before the event", ok: committedTs < rule.endTs, detail: `committed ${secondsBefore}s before the event (slot ${r.committedSlot.toString()})`, verify: `npm run verify -- ${key}` });
  if (rule.feedName === "unknown feed") add({ id: "rules-hash", group: "commitment", label: "The committed rules hash matches the rules rebuilt from the on-chain rule", ok: false, detail: `feed ${feedId} is not a feed this app knows, so the rules text cannot be rebuilt`, verify: `npm run verify -- ${key}` });
  else {
    const rh = rulesHash(rule, version).toString("hex"), sh = sourcesHash(rule, version).toString("hex");
    add({ id: "rules-hash", group: "commitment", label: "The committed rules hash matches the rules rebuilt from the on-chain rule", ok: rh === hex(r.rulesHash), detail: `rules text v${version} rebuilt from the enforced parameters hashes to ${rh.slice(0, 16)}…; committed ${hex(r.rulesHash).slice(0, 16)}…`, verify: `npm run verify -- ${key}` });
    add({ id: "sources-hash", group: "commitment", label: "The committed sources hash matches the sources rebuilt from the on-chain rule", ok: sh === hex(r.sourcesHash), detail: `sources document v${version} hashes to ${sh.slice(0, 16)}…; committed ${hex(r.sourcesHash).slice(0, 16)}…`, verify: `npm run verify -- ${key}` });
  }
  if (pm) {
    add({ id: "no-hand-resolution", group: "authority", label: "No person can resolve the pm-AMM market by hand", ok: pm.authority.equals(authorityPda()), detail: `the pm-AMM authority is ${pm.authority.toBase58()}, ${pm.authority.equals(authorityPda()) ? "the program's PDA, which only the program can sign for" : "NOT the program's PDA"}`, verify: `npm run attack -- override ${key}` });
    add({ id: "same-end-time", group: "authority", label: "The pm-AMM market ends when the committed rule says", ok: pm.endTs === rule.endTs, detail: `pm-AMM end ${iso(pm.endTs)}; committed ${iso(rule.endTs)}`, verify: `npm run verify -- ${key}` });
  } else add({ id: "no-hand-resolution", group: "authority", label: "No person can resolve the pm-AMM market by hand", ok: false, detail: "the pm-AMM market account could not be read", verify: `npm run verify -- ${key}` });

  let settled: Receipt["settled"] = null;
  let voided: Receipt["voided"] = null;
  if (r.outcome === 1 || r.outcome === 2) {
    const sp = BigInt(r.settlePrice.toString()), sc = BigInt(r.settleConf.toString()), pt = Number(r.settlePublishTime.toString());
    const recomputed = evaluateRule(rule, { feedId, price: sp, conf: sc, expo: r.settleExpo, publishTime: pt });
    const chk = checkSettlement({ recordOutcome: r.outcome, pmResolved: !!pm?.resolved, pmWinningSide: pm?.winningSide ?? 0, recomputed });
    add({ id: "outcome-recomputed", group: "settlement", label: "The outcome recomputed from the committed rule matches the settlement", ok: chk.match, detail: `record ${sideName(r.outcome)}, pm-AMM ${sideName(pm?.winningSide ?? 0)}, recomputed from the rule ${sideName(chk.expected)}${chk.match ? "" : ": " + chk.problems.join("; ")}`, verify: `npm run market -- resolve ${key}` });
    add({ id: "evidence-in-window", group: "settlement", label: "The settling Pyth update is inside the committed window, on the committed feed, within the confidence limit", ok: recomputed.ok, detail: recomputed.ok ? `price ${priceString(sp, r.settleExpo)} (confidence ${priceString(sc, r.settleExpo)}) published ${iso(pt)}, window ${iso(rule.endTs)} to ${iso(windowEnd)}` : `not valid evidence: ${recomputed.reason}`, verify: `npm run market -- resolve ${key}` });
    if (ev) add({ id: "earliest-recorded", group: "settlement", label: "The settling update is the earliest that anyone submitted", ok: best === pt, detail: `recorded candidate publish_time ${best}; settled on publish_time ${pt}${best === pt ? "" : ": they differ"}`, verify: `npm run market -- resolve ${key}` });
    const settler = r.settler.toBase58();
    const kind = ctx.keepers.some((k) => k.pubkey === settler) ? "keeper" : ctx.builder?.pubkey === settler ? "builder" : "other";
    settled = { outcome: r.outcome === 1 ? "YES" : "NO", price: priceString(sp, r.settleExpo), publishTime: pt, settler, settlerKind: kind };
  } else if (r.outcome === 3) {
    const chk = checkVoid({ recordOutcome: r.outcome, pmResolved: !!pm?.resolved, pmWinningSide: pm?.winningSide ?? 0, bestPublishTime: best });
    add({ id: "void-verified", group: "settlement", label: "The market was voided with no evidence and pm-AMM stayed unresolved", ok: chk.match, detail: chk.match ? `record VOID, pm-AMM unresolved (no YES/NO payout); LPs can reclaim matched liquidity` : chk.problems.join("; "), verify: `npm run market -- resolve ${key}` });
    const settler = r.settler.toBase58();
    const kind = ctx.keepers.some((k) => k.pubkey === settler) ? "keeper" : ctx.builder?.pubkey === settler ? "builder" : "other";
    voided = { settler, settlerKind: kind, slot: Number(r.settleSlot.toString()) };
  }

  // ---- facts: the Resolution Profile (no number, no band)
  const F: Fact[] = [];
  F.push({ id: "question", label: "The question", value: question, kind: "stated" });
  F.push({ id: "rule", label: "Resolves YES if", value: `a fully verified Pyth ${rule.feedName} update published in [${iso(rule.endTs)}, ${iso(windowEnd)}] with confidence at most ${rule.maxConfBps} bps of its price has price strictly above $${strike}; otherwise NO`, kind: "verified", verify: `npm run verify -- ${key}` });
  F.push({ id: "committed", label: "Rules committed", value: `${secondsBefore}s before the event, at slot ${r.committedSlot.toString()}; rules hash ${hex(r.rulesHash).slice(0, 12)}…, sources hash ${hex(r.sourcesHash).slice(0, 12)}…`, kind: "verified", verify: `npm run verify -- ${key}` });
  F.push({ id: "selection", label: "Which update settles it", value: flow === "earliest-wins" ? "the earliest in-window update anyone submitted; a later or equal one is refused" : "legacy rule: the first valid in-window update submitted wins, so the settler can choose among in-window prices", kind: "verified", verify: `npm run verify -- ${key}` });
  F.push({ id: "who-resolves", label: "Who can resolve it by hand", value: pm && pm.authority.equals(authorityPda()) ? "no one: the pm-AMM authority is the program's PDA" : "UNKNOWN: could not confirm the pm-AMM authority", kind: "verified", verify: `npm run attack -- override ${key}` });
  const editers = ctx.instructions.filter((i) => /update|edit|set_rule|change|amend/i.test(i));
  F.push({ id: "edit", label: "Who can edit the committed rule", value: editers.length ? `INSTRUCTIONS THAT MAY EDIT: ${editers.join(", ")}` : `no instruction can: the program's instructions are ${ctx.instructions.join(", ")}`, kind: "verified", verify: `npm run attack -- update-rules ${key}` });
  if (ctx.upgradeAuthority !== undefined) F.push({ id: "upgrade", label: "Program upgrade authority", value: ctx.upgradeAuthority === null ? "frozen: the program can never change" : `${ctx.upgradeAuthority}: it could ship a new program that edits rules. NOT frozen`, kind: ctx.upgradeAuthority === null ? "verified" : "limit" });
  F.push({ id: "watcher", label: "What settlement needs", value: flow === "earliest-wins" ? `anyone submits in-window updates and finalizes ${FINALIZE_DELAY_SECS}s after the window; the earliest recorded wins. This assumes at least one honest watcher submits the first update (a keeper does)` : "anyone resolves with a valid in-window update; nothing prevents a settler from waiting for a favourable one", kind: "limit" });
  F.push({ id: "void", label: "If nobody settles in time", value: `anyone can call void_market ${VOID_DELAY_SECS}s after the window closes (locking outcome = VOID so pm-AMM never pays YES/NO) and LPs can reclaim matched YES+NO liquidity as USDC; single-side trader tokens in third-party pm-AMM require pairing to redeem`, kind: "limit" });
  F.push({ id: "test-money", label: "Network and money", value: "Solana devnet, mock USDC; the Resolution Trust and pm-AMM programs are not audited", kind: "limit" });
  if (settled) F.push({ id: "settled", label: "Settled", value: `${settled.outcome} on the update published ${iso(settled.publishTime)} (price ${settled.price}); settled by ${settled.settler.slice(0, 8)}… (${settled.settlerKind === "keeper" ? "a keeper wallet" : settled.settlerKind === "builder" ? "the builder wallet" : "another wallet"})`, kind: "verified", verify: `npm run market -- resolve ${key}` });
  if (voided) F.push({ id: "voided", label: "Voided", value: `VOID at slot ${voided.slot} by ${voided.settler.slice(0, 8)}… (${voided.settlerKind === "keeper" ? "a keeper wallet" : voided.settlerKind === "builder" ? "the builder wallet" : "another wallet"}); pm-AMM stayed unresolved`, kind: "verified", verify: `npm run market -- resolve ${key}` });

  return { market: key, name: pm?.name ?? question, flow, phase, phaseText, rule, question, facts: F, checks, settled, voided, failing: checks.filter((c) => !c.ok).map((c) => c.id) };
}
