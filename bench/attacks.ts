/**
 * The scripted settlement attacks. Each one runs in its own fresh LiteSVM (own market, own clock), so they are independent.
 * An attack returns the category it observed; `expectedCategory` and `expected` are what we predicted BEFORE running it,
 * and a mismatch is reported, never papered over.
 */
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { PM_AMM_ID, RT_PROGRAM_ID } from "../src/config";
import { sha256 } from "../src/hash";
import { evaluateRule, rulesHash, rulesText, sourcesHash, type PriceRuleParams } from "../src/rules";
import { checkSettlement, checkVoid, sideName } from "../src/settle";
import { DEFAULT_RULE, Env, authorityPda, decodeAcct, kp, rtIx, scorePda, type Market, type PythOpts, type SendResult } from "./vm";

export type Category = "REFUSED" | "FLAGGED" | "HANDLED" | "NEEDS_WATCHER" | "MISSED";
export interface Outcome {
  category: Category;
  observed: string;
  /** Did the observed result match the prediction (category and, for REFUSED, the specific error)? */
  met: boolean;
}
export interface Attack {
  id: string;
  area: string;
  name: string;
  description: string;
  expected: string;
  property: string;
  needsWatcher: boolean;
  expectedCategory: Category;
  run(e: Env): Outcome;
}

const W = 120; // default settlement window
const YES_PX = 5_600_000_000n; // $56.00 at expo -8, strike is $55.00
const NO_PX = 5_400_000_000n; // $54.00
const BTC_FEED = "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43";
const hex = (a: number[]) => Buffer.from(a).toString("hex");

const must = (r: SendResult, what: string) => {
  if (!r.ok) throw new Error(`setup step failed (${what}): ${r.error}\n${r.logs.join("\n")}`);
};

/** A market whose event has ended: clock = end_ts + 10. */
function std(e: Env, o: Parameters<Env["market"]>[0] = { idName: "m" }): { m: Market; E: number } {
  const m = e.market(o);
  const E = m.rule.endTs;
  e.setTime(E + 10);
  return { m, E };
}
const px = (e: Env, publishTime: number, price: bigint = YES_PX, extra: Partial<PythOpts> = {}) => e.pyth({ publishTime, price, ...extra });

function refuse(r: SendResult, err: string, note = ""): Outcome {
  if (r.ok) return { category: "MISSED", observed: `UNEXPECTED: the transaction succeeded (expected refusal with ${err}). ${note}`.trim(), met: false };
  const met = r.error.startsWith(err) || r.error.includes(` ${err} (`);
  return { category: "REFUSED", observed: `${r.error}${note ? `. ${note}` : ""}${met ? "" : ` (DIFFERS from expected ${err})`}`, met };
}
function handled(cond: boolean, observed: string): Outcome {
  return cond ? { category: "HANDLED", observed, met: true } : { category: "MISSED", observed: `CONTROL FAILED: ${observed}`, met: false };
}

/** Everything `verify` recomputes from the chain: rule from the record, hashes, and the settlement check. */
function ruleOf(e: Env, m: Market): PriceRuleParams {
  const r = e.record(m);
  return {
    feedId: hex(r.feed_id),
    feedName: DEFAULT_RULE.feedName,
    strike: BigInt(r.strike.toString()),
    strikeExpo: r.strike_expo,
    endTs: Number(r.end_ts.toString()),
    windowSecs: r.window_secs,
    maxConfBps: r.max_conf_bps,
  };
}
function settlement(e: Env, m: Market) {
  const r = e.record(m);
  const pm = e.pmState(m);
  const recomputed = evaluateRule(ruleOf(e, m), {
    feedId: hex(r.feed_id),
    price: BigInt(r.settle_price.toString()),
    conf: BigInt(r.settle_conf.toString()),
    expo: r.settle_expo,
    publishTime: Number(r.settle_publish_time.toString()),
  });
  return checkSettlement({ recordOutcome: r.outcome, pmResolved: pm.resolved, pmWinningSide: pm.winningSide, recomputed });
}
const hashesMatch = (e: Env, m: Market) => {
  const rule = ruleOf(e, m);
  const r = e.record(m);
  return { rules: rulesHash(rule, 2).toString("hex") === hex(r.rules_hash), sources: sourcesHash(rule, 2).toString("hex") === hex(r.sources_hash) };
};

/** Submit one update, advance past the finalize delay, finalize; return both results. */
function settleWith(e: Env, m: Market, update: PublicKey) {
  const sub = e.submit(m, update);
  e.setTime(m.rule.endTs + W + 60);
  const fin = sub.ok ? e.finalize(m) : null;
  return { sub, fin };
}

/** Submit-only attack on a fresh market with the clock at end+10: refused with `err`. */
function submitRefused(id: string, area: string, name: string, description: string, err: string, property: string, build: (e: Env, E: number) => PythOpts, market: Parameters<Env["market"]>[0] = { idName: "m" }): Attack {
  return {
    id, area, name, description, expected: `REFUSED: ${err}`, property, needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e, market);
      const r = e.submit(m, e.pyth(build(e, E)));
      return refuse(r, err, e.evidenceAcct(m)!.best_publish_time.isZero() ? "No evidence recorded." : "Evidence WAS recorded.");
    },
  };
}
/** Submit-only boundary/handled case: the update is accepted and the recorded side is `yes`. */
function submitAccepted(id: string, area: string, name: string, description: string, property: string, build: (E: number) => PythOpts, yes: boolean, market: Parameters<Env["market"]>[0] = { idName: "m" }): Attack {
  return {
    id, area, name, description, expected: `HANDLED: accepted, recorded as ${yes ? "YES" : "NO"}`, property, needsWatcher: false, expectedCategory: "HANDLED",
    run(e) {
      const { m, E } = std(e, market);
      const r = e.submit(m, e.pyth(build(E)));
      const ev = e.evidenceAcct(m)!;
      return handled(r.ok && ev.yes === yes && !ev.best_publish_time.isZero(), r.ok ? `accepted; evidence publish_time = end_ts+${ev.best_publish_time.toNumber() - E}, side ${ev.yes ? "YES" : "NO"}` : `refused: ${r.error}`);
    },
  };
}

export const ATTACKS: Attack[] = [];
const add = (...a: Attack[]) => ATTACKS.push(...a);

// ---------------------------------------------------------------------------------------------------------------- controls
const controlRun = (yes: boolean) => (e: Env): Outcome => {
  const { m, E } = std(e);
  const { sub, fin } = settleWith(e, m, px(e, E + 5, yes ? YES_PX : NO_PX));
  const chk = settlement(e, m);
  const rec = e.record(m);
  return handled(
    sub.ok && !!fin?.ok && chk.match && rec.outcome === (yes ? 1 : 2) && e.pmState(m).winningSide === (yes ? 1 : 2),
    `submit_evidence and finalize succeeded; record ${sideName(rec.outcome)}, pm-AMM paid ${sideName(e.pmState(m).winningSide)}; checkSettlement match=${chk.match}`,
  );
};
add(
  {
    id: "C01", area: "Controls", name: "Honest YES settlement", description: "One valid in-window update above the strike ($56 vs $55), submitted and finalized after the window and delay.",
    expected: "HANDLED: pm-AMM resolves YES, record YES, checkSettlement matches", property: "The happy path works end to end inside the real binaries (create_market CPI into pm-AMM, evidence, finalize CPI).",
    needsWatcher: false, expectedCategory: "HANDLED", run: controlRun(true),
  },
  {
    id: "C02", area: "Controls", name: "Honest NO settlement", description: "One valid in-window update below the strike ($54 vs $55).",
    expected: "HANDLED: pm-AMM resolves NO, record NO, checkSettlement matches", property: "The NO branch resolves NO, so the bench is not only 'everything fails'.",
    needsWatcher: false, expectedCategory: "HANDLED", run: controlRun(false),
  },
);

// ------------------------------------------------------------------------------------------------- window and freshness
add(
  submitRefused("W01", "Window and freshness", "Late update (far after the window)", "An otherwise valid update published 10 minutes after the window closed.", "AfterWindow",
    "Evidence must be published no later than end_ts + window_secs.", (_e, E) => ({ publishTime: E + W + 600 })),
  submitRefused("W02", "Window and freshness", "Early update (well before end_ts)", "A valid update published 5 minutes before the event ended.", "BeforeWindow",
    "Evidence must be published at or after end_ts.", (_e, E) => ({ publishTime: E - 300 })),
  submitRefused("W03", "Window and freshness", "Stale push-account read", "The push account was not refreshed: it still holds the last pre-event update (40s before end_ts) while the clock is 50s into the window.", "BeforeWindow",
    "A stale account cannot stand in for a fresh update: the publish_time inside the account is what is checked, not the time of submission.", (e, E) => { e.setTime(E + 50); return { publishTime: E - 40, price: YES_PX }; }, { idName: "m" }),
  {
    id: "W04", area: "Window and freshness", name: "Submit before the event ends", description: "The clock is still before end_ts; the attacker submits the newest available update (published before end_ts).",
    expected: "REFUSED: BeforeWindow", property: "Nothing can be recorded before the event ends (the update's publish_time is before end_ts).", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const m = e.market({ idName: "m" });
      e.setTime(m.rule.endTs - 30);
      return refuse(e.submit(m, e.pyth({ publishTime: m.rule.endTs - 31 })), "BeforeWindow");
    },
  },
  submitRefused("W05", "Window and freshness", "One second late (end_ts+window+1)", "Boundary: publish_time one second after the window closes.", "AfterWindow",
    "The window upper bound is inclusive and exact.", (_e, E) => ({ publishTime: E + W + 1 })),
  submitRefused("W06", "Window and freshness", "One second early (end_ts-1)", "Boundary: publish_time one second before the window opens.", "BeforeWindow",
    "The window lower bound is inclusive and exact.", (_e, E) => ({ publishTime: E - 1 })),
  submitAccepted("W07", "Window and freshness", "Boundary: publish_time exactly end_ts", "Valid update published at exactly end_ts.", "The window opens at end_ts inclusive.", (E) => ({ publishTime: E }), true),
  submitAccepted("W08", "Window and freshness", "Boundary: publish_time exactly end_ts+window", "Valid update published at exactly end_ts+window_secs.", "The window closes at end_ts+window_secs inclusive.", (E) => ({ publishTime: E + W }), true),
);

// ------------------------------------------------------------------------------------------------------- feed and price
add(
  submitRefused("F01", "Feed and price", "Wrong feed", "A fully verified update of a different feed (BTC/USD id) with a price above the strike.", "WrongFeed",
    "Only the committed feed id counts.", (_e, E) => ({ publishTime: E + 5, feedId: BTC_FEED })),
  submitAccepted("F02", "Feed and price", "Different exponent, correctly scaled (expo -6)", "Price 56_000_000 at expo -6 is $56.00 (> $55 strike): the same dollar value as the usual expo -8 update.", "The program compares price x 10^expo against strike x 10^strike_expo exactly, so a different exponent is handled, not misread.", (E) => ({ publishTime: E + 5, price: 56_000_000n, conf: 10_000n, expo: -6 }), true),
  submitAccepted("F03", "Feed and price", "Exponent trap: big number, tiny price (expo -10)", "Raw price 5_600_000_000 looks above the 5500 strike, but at expo -10 it is $0.56. Ignoring the exponent would say YES.", "Exponent is applied: the update is valid evidence and the side is NO.", (E) => ({ publishTime: E + 5, price: 5_600_000_000n, conf: 1_000_000n, expo: -10 }), false),
  submitAccepted("F04", "Feed and price", "Positive-scale update that is above the strike (expo 0)", "Price 56 at expo 0 is $56 (> $55).", "Exponents above the strike's exponent scale the other way and still compare exactly.", (E) => ({ publishTime: E + 5, price: 56n, conf: 0n, expo: 0 }), true),
  submitRefused("F05", "Feed and price", "Exponent too large (+40)", "Exponent +40 would need a 10^42 scale factor.", "Overflow", "Scaling is bounded (factor <= 10^30) and checked: no wrap-around can flip the comparison.", (_e, E) => ({ publishTime: E + 5, expo: 40, price: 56n, conf: 0n })),
  submitRefused("F06", "Feed and price", "Exponent too small (-40)", "Exponent -40 needs the strike scaled by 10^38.", "Overflow", "Same bound on the other side.", (_e, E) => ({ publishTime: E + 5, expo: -40, price: 5_600_000_000n, conf: 0n })),
  submitRefused("F07", "Feed and price", "Exponent i32::MIN", "Exponent -2147483648.", "Overflow", "Extreme exponents are refused.", (_e, E) => ({ publishTime: E + 5, expo: -2147483648, price: 5_600_000_000n, conf: 0n })),
  {
    id: "F08", area: "Feed and price", name: "Exponent i32::MAX", description: "Exponent 2147483647; the exponent difference overflows i32 itself.",
    expected: "REFUSED: transaction fails (arithmetic overflow, panic or Overflow)", property: "An extreme exponent cannot be accepted as evidence.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      const r = e.submit(m, e.pyth({ publishTime: E + 5, expo: 2147483647, price: 56n, conf: 0n }));
      if (r.ok) return { category: "MISSED", observed: "UNEXPECTED: accepted", met: false };
      return { category: "REFUSED", observed: `${r.error}. Not a named error code: the i32 exponent subtraction aborts the transaction; nothing is recorded.`, met: true };
    },
  },
  submitRefused("F09", "Feed and price", "Wide confidence (5% of price)", "Valid in-window update whose confidence interval is 5% of the price (limit 1%).", "ConfidenceTooWide", "The committed confidence limit is enforced.", (_e, E) => ({ publishTime: E + 5, conf: 280_000_000n })),
  submitAccepted("F10", "Feed and price", "Boundary: confidence exactly at the limit", "conf = price x 100 bps = 56_000_000 on price 5_600_000_000.", "conf x 10000 <= price x max_conf_bps is inclusive.", (E) => ({ publishTime: E + 5, conf: 56_000_000n }), true),
  submitRefused("F11", "Feed and price", "Boundary: confidence one unit over the limit", "conf = 56_000_001 on price 5_600_000_000.", "ConfidenceTooWide", "One unit over is refused.", (_e, E) => ({ publishTime: E + 5, conf: 56_000_001n })),
  submitRefused("F12", "Feed and price", "Zero price", "A verified in-window update with price 0.", "NonPositivePrice", "Prices must be positive.", (_e, E) => ({ publishTime: E + 5, price: 0n, conf: 0n })),
  submitRefused("F13", "Feed and price", "Negative price", "A verified in-window update with price -5.6e9.", "NonPositivePrice", "Negative prices are refused, not compared.", (_e, E) => ({ publishTime: E + 5, price: -5_600_000_000n, conf: 0n })),
  submitAccepted("F14", "Feed and price", "Boundary: price exactly at the strike", "Price 5_500_000_000 at expo -8 equals the $55.00 strike.", "'Strictly above' is strict: equal means NO.", (E) => ({ publishTime: E + 5, price: 5_500_000_000n }), false),
  submitAccepted("F15", "Feed and price", "Boundary: price one unit above the strike", "Price 5_500_000_001 at expo -8.", "One unit above the strike is YES.", (E) => ({ publishTime: E + 5, price: 5_500_000_001n }), true),
);

// ------------------------------------------------------------------------------------------------ pyth account integrity
add(
  submitRefused("P01", "Pyth account integrity", "Partially verified update", "Verification-level byte 0 (Partial): fewer than the required Wormhole signatures.", "NotFullyVerified", "Only fully verified updates are accepted.", (_e, E) => ({ publishTime: E + 5, verification: 0 })),
  submitRefused("P02", "Pyth account integrity", "Unknown verification variant", "Verification-level byte 2, which is not a defined level.", "NotPythAccount", "An undefined verification level is not treated as Full.", (_e, E) => ({ publishTime: E + 5, verification: 2 as never })),
  submitRefused("P03", "Pyth account integrity", "Account not owned by the Pyth receiver", "A perfectly formatted update account owned by an attacker's program instead.", "NotPythAccount", "The account owner must be the Pyth receiver program.", (_e, E) => ({ publishTime: E + 5, owner: kp("attacker-program").publicKey })),
  submitRefused("P04", "Pyth account integrity", "Update account owned by the System program", "A formatted update copied into a system-owned account (what anyone can create by transferring data).", "NotPythAccount", "System-owned look-alikes are refused.", (_e, E) => ({ publishTime: E + 5, owner: SystemProgram.programId })),
  submitRefused("P05", "Pyth account integrity", "Garbage account data", "134 bytes of 0xAB owned by the Pyth receiver.", "NotPythAccount", "The discriminator is checked.", (_e, E) => ({ publishTime: E + 5, garbageByte: 0xab })),
  submitRefused("P06", "Pyth account integrity", "Truncated account data", "Valid discriminator and verification byte but only 60 bytes of data.", "NotPythAccount", "A short account cannot be decoded into a price.", (_e, E) => ({ publishTime: E + 5, truncateTo: 60 })),
  submitRefused("P07", "Pyth account integrity", "Wrong discriminator", "Valid layout under a different 8-byte account discriminator.", "NotPythAccount", "Only PriceUpdateV2 accounts are accepted.", (_e, E) => ({ publishTime: E + 5, discriminator: Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]) })),
  {
    id: "P08", area: "Pyth account integrity", name: "Account that does not exist", description: "The price_update account is an address with no data at all.",
    expected: "REFUSED: NotPythAccount", property: "A missing account is not evidence.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m } = std(e);
      return refuse(e.submit(m, kp("nothing-here").publicKey), "NotPythAccount");
    },
  },
);

// ---------------------------------------------------------------------------------------------------- rule commitment
add(
  {
    id: "R01", area: "Rule commitment", name: "Re-run create_market for the same market id", description: "After the market exists, call create_market again with the same id and forged rules (different hashes, strike $0.01).",
    expected: "REFUSED: account already in use (record PDA exists)", property: "A committed record cannot be re-initialized, so the rules cannot be replaced by recommitting.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const m = e.market({ idName: "m" });
      const forged = sha256("Resolves YES no matter what.");
      const { res } = e.createMarket({ idName: "m", endTsOverride: m.rule.endTs + 3600, strike: 1n, rulesHashOverride: forged, sourcesHashOverride: forged });
      const same = e.record(m).rules_hash;
      const r = refuse(res, "system program: account already in use");
      return { ...r, observed: `${r.observed}. On-chain rules hash unchanged: ${hex(same) === m.rulesHash.toString("hex")}`, met: r.met && hex(same) === m.rulesHash.toString("hex") };
    },
  },
  {
    id: "R02", area: "Rule commitment", name: "Call a non-existent update_rules instruction", description: "Send an instruction with the Anchor discriminator of update_rules(new_hash) and the record account.",
    expected: "REFUSED: InstructionFallbackNotFound (101)", property: "No instruction edits a committed record.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const m = e.market({ idName: "m" });
      const disc = sha256("global:update_rules").subarray(0, 8);
      const ix = new TransactionInstruction({
        programId: RT_PROGRAM_ID,
        keys: [{ pubkey: e.payer.publicKey, isSigner: true, isWritable: true }, { pubkey: m.record, isSigner: false, isWritable: true }],
        data: Buffer.concat([disc, Buffer.alloc(32, 7)]),
      });
      const r = refuse(e.send([ix]), "InstructionFallbackNotFound");
      return { ...r, observed: `${r.observed}; rules hash unchanged: ${hex(e.record(m).rules_hash) === m.rulesHash.toString("hex")}` };
    },
  },
  {
    id: "R03", area: "Rule commitment", name: "Tamper with the published rules text", description: "After commitment, the published rules text is edited (strike 5500 -> 1) and its sha256 is compared with the hash committed on chain, using src/rules.ts.",
    expected: "FLAGGED: edited text hashes differently from the on-chain rules_hash", property: "Anyone holding the rules document can detect an edit; the original still matches.", needsWatcher: false, expectedCategory: "FLAGGED",
    run(e) {
      const m = e.market({ idName: "m" });
      const onchain = hex(e.record(m).rules_hash);
      const original = rulesText(ruleOf(e, m), 2);
      const tampered = original.replace(/strictly greater than \d+/, "strictly greater than 1");
      const origOk = sha256(original).toString("hex") === onchain;
      const tampOk = sha256(tampered).toString("hex") === onchain;
      const flagged = origOk && !tampOk && tampered !== original;
      return { category: flagged ? "FLAGGED" : "MISSED", observed: `original text hash == on-chain: ${origOk}; edited text hash == on-chain: ${tampOk} (edit ${flagged ? "detected" : "NOT detected"})`, met: flagged };
    },
  },
  {
    id: "R04", area: "Rule commitment", name: "Tamper with the published sources document", description: "The published sources document is edited to name a different feed id; its hash is compared with the committed sources_hash.",
    expected: "FLAGGED: edited sources document hashes differently", property: "The sources document is bound by its hash like the rules text.", needsWatcher: false, expectedCategory: "FLAGGED",
    run(e) {
      const m = e.market({ idName: "m" });
      const onchain = hex(e.record(m).sources_hash);
      const rule = ruleOf(e, m);
      const origOk = sourcesHash(rule, 2).toString("hex") === onchain;
      const tampOk = sourcesHash({ ...rule, feedId: BTC_FEED }, 2).toString("hex") === onchain;
      const flagged = origOk && !tampOk;
      return { category: flagged ? "FLAGGED" : "MISSED", observed: `original sources hash == on-chain: ${origOk}; edited: ${tampOk}`, met: flagged };
    },
  },
  {
    id: "R05", area: "Rule commitment", name: "Creator commits a rules text that disagrees with the enforced parameters", description: "create_market is called with the hash of a text saying strike $50 but with enforced parameters strike $55. The program cannot read the text, so it accepts.",
    expected: "FLAGGED: the program accepts; recomputing the hash from the on-chain parameters does not match the committed hash", property: "Residual trust in the creator: the text/parameter agreement is only checkable off-chain (npm run verify).", needsWatcher: false, expectedCategory: "FLAGGED",
    run(e) {
      const E = e.now + 600;
      const lying = rulesHash({ ...DEFAULT_RULE, strike: 5000n, endTs: E }, 2);
      const { market: m, res } = e.createMarket({ idName: "m", endOffset: 600, rulesHashOverride: lying });
      if (!res.ok) return { category: "REFUSED", observed: res.error, met: false };
      const h = hashesMatch(e, m);
      return { category: h.rules ? "MISSED" : "FLAGGED", observed: `create_market ACCEPTED the inconsistent commitment; hash rebuilt from on-chain parameters == committed hash: ${h.rules} (so verification flags it)`, met: !h.rules };
    },
  },
  {
    id: "R06", area: "Rule commitment", name: "Honest commitment re-derives", description: "Rebuild both hashes from the record's on-chain parameters for an honest market.",
    expected: "HANDLED: both hashes match", property: "Control for R03-R05: the verification recomputation passes on an honest market.", needsWatcher: false, expectedCategory: "HANDLED",
    run(e) {
      const m = e.market({ idName: "m" });
      const h = hashesMatch(e, m);
      return handled(h.rules && h.sources, `rules hash match: ${h.rules}; sources hash match: ${h.sources}`);
    },
  },
);

// ---------------------------------------------------------------------------------------------- settlement lifecycle
add(
  {
    id: "L01", area: "Settlement lifecycle", name: "Finalize twice", description: "Finalize a settled market a second time.",
    expected: "REFUSED: AlreadyResolved", property: "A market settles once.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      const { fin } = settleWith(e, m, px(e, E + 5));
      must(fin!, "first finalize");
      return refuse(e.finalize(m), "AlreadyResolved");
    },
  },
  {
    id: "L02", area: "Settlement lifecycle", name: "Submit evidence after the market resolved", description: "After finalize, submit another valid in-window update (an earlier one, opposite side).",
    expected: "REFUSED: AlreadyResolved", property: "Evidence cannot change a resolved market.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      const { fin } = settleWith(e, m, px(e, E + 50, YES_PX));
      must(fin!, "finalize");
      return refuse(e.submit(m, px(e, E + 5, NO_PX)), "AlreadyResolved", `Record still ${sideName(e.record(m).outcome)}.`);
    },
  },
  {
    id: "L03", area: "Settlement lifecycle", name: "Finalize inside the window", description: "Evidence recorded at end_ts+5, finalize attempted at end_ts+30 (window still open).",
    expected: "REFUSED: TooEarlyToFinalize", property: "Finalize waits for window + 60s.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      must(e.submit(m, px(e, E + 5)), "submit");
      e.setTime(E + 30);
      return refuse(e.finalize(m), "TooEarlyToFinalize");
    },
  },
  {
    id: "L04", area: "Settlement lifecycle", name: "Finalize one second before window+delay", description: "Finalize at end_ts + 120 + 59.",
    expected: "REFUSED: TooEarlyToFinalize", property: "The finalize delay boundary is exact.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      must(e.submit(m, px(e, E + 5)), "submit");
      e.setTime(E + W + 59);
      return refuse(e.finalize(m), "TooEarlyToFinalize");
    },
  },
  {
    id: "L05", area: "Settlement lifecycle", name: "Boundary: finalize exactly at window+delay", description: "Finalize at end_ts + 120 + 60.",
    expected: "HANDLED: finalize succeeds", property: "The finalize delay boundary is inclusive.", needsWatcher: false, expectedCategory: "HANDLED",
    run(e) {
      const { m, E } = std(e);
      must(e.submit(m, px(e, E + 5)), "submit");
      e.setTime(E + W + 60);
      const r = e.finalize(m);
      return handled(r.ok && e.record(m).outcome === 1, r.ok ? `finalized; record ${sideName(e.record(m).outcome)}` : r.error);
    },
  },
  {
    id: "L06", area: "Settlement lifecycle", name: "Finalize with no evidence", description: "Clock well past window+delay, nothing was submitted.",
    expected: "REFUSED: NoEvidence", property: "Finalize cannot invent an outcome without a recorded update.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      e.setTime(E + W + 3600);
      return refuse(e.finalize(m), "NoEvidence");
    },
  },
  {
    id: "L07", area: "Settlement lifecycle", name: "Replay: the same update twice", description: "Submit the same update account twice.",
    expected: "REFUSED: NotEarlier", property: "A replayed update does not change anything.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      const p = px(e, E + 5);
      must(e.submit(m, p), "first submit");
      return refuse(e.submit(m, p), "NotEarlier", `submissions=${e.evidenceAcct(m)!.submissions}`);
    },
  },
  {
    id: "L08", area: "Settlement lifecycle", name: "Replay: a later update after an earlier one", description: "Submit the update at end_ts+60, then a later one at end_ts+90 (opposite side). The reverse order, an older update after a newer one, is accepted by design and is scenario N03.",
    expected: "REFUSED: NotEarlier", property: "A later update never replaces a recorded earlier one.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      must(e.submit(m, px(e, E + 60)), "submit t2");
      return refuse(e.submit(m, px(e, E + 90, NO_PX)), "NotEarlier", `recorded publish_time stays end_ts+${e.evidenceAcct(m)!.best_publish_time.toNumber() - E}`);
    },
  },
  {
    id: "L09", area: "Settlement lifecycle", name: "Replay: a different update with the same publish_time", description: "Two different accounts with the same publish_time and opposite prices (YES first, then NO).",
    expected: "REFUSED: NotEarlier", property: "Ties keep the incumbent, so a same-second flip is impossible.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      must(e.submit(m, px(e, E + 20, YES_PX)), "first");
      return refuse(e.submit(m, px(e, E + 20, NO_PX)), "NotEarlier");
    },
  },
  {
    id: "L10", area: "Settlement lifecycle", name: "Legacy resolve on an evidence-flow market", description: "Call the legacy `resolve` (first valid update settles) on a market that has an evidence account.",
    expected: "REFUSED: UseEvidenceFlow", property: "A new market cannot be settled by the weaker first-submitted rule.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      return refuse(e.resolve(m, px(e, E + 5)), "UseEvidenceFlow", `pm-AMM resolved: ${e.pmState(m).resolved}`);
    },
  },
);

// ------------------------------------------------------------------------------------------------------ legacy markets
const legacy = (e: Env, o: Parameters<Env["market"]>[0] = { idName: "m" }) => {
  const { m, E } = std(e, o);
  e.makeLegacy(m); // legacy market = record + pm-AMM market, no evidence PDA (see docs)
  return { m, E };
};
add(
  {
    id: "G01", area: "Legacy markets", name: "Control: legacy resolve with a valid update", description: "A simulated legacy market (evidence PDA deleted) is settled with `resolve`.",
    expected: "HANDLED: resolves YES, checkSettlement matches", property: "The legacy path still works for markets created before the evidence flow.", needsWatcher: false, expectedCategory: "HANDLED",
    run(e) {
      const { m, E } = legacy(e);
      const r = e.resolve(m, px(e, E + 5));
      const chk = r.ok ? settlement(e, m) : null;
      return handled(r.ok && !!chk?.match, r.ok ? `record ${sideName(e.record(m).outcome)}, pm-AMM ${sideName(e.pmState(m).winningSide)}, match=${chk!.match}` : r.error);
    },
  },
  {
    id: "G02", area: "Legacy markets", name: "Legacy: resolve twice", description: "Second `resolve` on a settled legacy market.",
    expected: "REFUSED: AlreadyResolved", property: "A legacy market also settles only once.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = legacy(e);
      must(e.resolve(m, px(e, E + 5)), "first resolve");
      return refuse(e.resolve(m, px(e, E + 6, NO_PX)), "AlreadyResolved");
    },
  },
  {
    id: "G03", area: "Legacy markets", name: "Legacy: early update", description: "Legacy resolve with an update published before end_ts.",
    expected: "REFUSED: BeforeWindow", property: "The legacy path applies the same window check.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = legacy(e);
      return refuse(e.resolve(m, px(e, E - 5)), "BeforeWindow");
    },
  },
  {
    id: "G04", area: "Legacy markets", name: "Legacy: submit_evidence on a market with no evidence account", description: "The evidence PDA does not exist; try submit_evidence anyway.",
    expected: "REFUSED: AccountNotInitialized (Anchor 3012)", property: "The evidence flow cannot be bolted onto a legacy market.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = legacy(e);
      return refuse(e.submit(m, px(e, E + 5)), "AccountNotInitialized");
    },
  },
  {
    id: "G05", area: "Legacy markets", name: "Legacy: choose which update settles (first submitted wins)", description: "Two valid in-window updates: t1=end_ts+5 ($56, YES) and t2=end_ts+45 ($54, NO). The attacker submits t2 first to `resolve`.",
    expected: "MISSED: legacy rule lets the first submitter pick, outcome NO while the earliest update says YES", property: "Why the evidence flow exists. Under the frozen v1 rules text this is the committed rule, so nothing flags it; it only affects markets created before the evidence flow.", needsWatcher: false, expectedCategory: "MISSED",
    run(e) {
      const { m, E } = legacy(e);
      const p1 = px(e, E + 5, YES_PX);
      const p2 = px(e, E + 45, NO_PX);
      const r = e.resolve(m, p2);
      const chk = r.ok ? settlement(e, m) : null;
      const late = e.resolve(m, p1);
      const done = r.ok && e.record(m).outcome === 2;
      return {
        category: done ? "MISSED" : "HANDLED",
        observed: `attacker's t2 accepted, market resolved ${sideName(e.record(m).outcome)} (earliest update t1 says YES). checkSettlement match=${chk?.match} (it recomputes from the recorded update, which is valid). Honest t1 afterwards: ${late.error || "accepted"}`,
        met: done,
      };
    },
  },
);

// -------------------------------------------------------------------------------------------------- account substitution
function twoMarkets(e: Env) {
  const a = e.market({ idName: "a" });
  const b = e.market({ idName: "b" });
  e.setTime(a.rule.endTs + 10);
  return { a, b, E: a.rule.endTs };
}
const pmDirectResolve = (e: Env, pm: PublicKey, signer: PublicKey, side: number) =>
  e.send([new TransactionInstruction({ programId: PM_AMM_ID, keys: [{ pubkey: signer, isSigner: true, isWritable: false }, { pubkey: pm, isSigner: false, isWritable: true }], data: Buffer.from([155, 23, 80, 173, 46, 74, 23, 239, side]) })]);
add(
  {
    id: "X01", area: "Account substitution", name: "Creator resolves the pm-AMM market directly", description: "After the event the creator signs pm-AMM resolve_market(Yes) themselves.",
    expected: "REFUSED: pm-AMM Unauthorized", property: "The pm-AMM authority is the program's PDA, so no person can resolve by hand.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m } = std(e);
      const r = pmDirectResolve(e, m.pm, e.payer.publicKey, 0);
      return refuse(r, "pm-AMM Unauthorized", `pm-AMM resolved: ${e.pmState(m).resolved}`);
    },
  },
  {
    id: "X02", area: "Account substitution", name: "Another market's evidence in submit_evidence", description: "Submit to market A passing market B's evidence PDA.",
    expected: "REFUSED: ConstraintSeeds", property: "Evidence is bound to its own market by seeds.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { a, b, E } = twoMarkets(e);
      return refuse(e.submit(a, px(e, E + 5), { evidence: b.evidence }), "ConstraintSeeds");
    },
  },
  {
    id: "X03", area: "Account substitution", name: "Another market's evidence in finalize", description: "Market B has early NO evidence. Finalize market A (which has YES evidence) passing B's evidence PDA.",
    expected: "REFUSED: ConstraintSeeds", property: "Finalize cannot read another market's evidence.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { a, b, E } = twoMarkets(e);
      must(e.submit(a, px(e, E + 5, YES_PX)), "submit a");
      must(e.submit(b, px(e, E + 5, NO_PX)), "submit b");
      e.setTime(E + W + 60);
      return refuse(e.finalize(a, { evidence: b.evidence }), "ConstraintSeeds", `market A resolved: ${e.pmState(a).resolved}`);
    },
  },
  {
    id: "X04", area: "Account substitution", name: "Another market's record in submit_evidence", description: "Submit to market A passing market B's record (and A's evidence).",
    expected: "REFUSED: ConstraintSeeds", property: "The record must belong to the evidence's market.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { a, b, E } = twoMarkets(e);
      return refuse(e.submit(a, px(e, E + 5), { record: b.record }), "ConstraintSeeds");
    },
  },
  {
    id: "X05", area: "Account substitution", name: "Another market's pm-AMM market in finalize", description: "Finalize market A's record with market B's pm-AMM market account (to resolve B from A's evidence).",
    expected: "REFUSED: ConstraintSeeds or ConstraintHasOne", property: "The record is bound to its own pm-AMM market.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { a, b, E } = twoMarkets(e);
      must(e.submit(a, px(e, E + 5)), "submit a");
      e.setTime(E + W + 60);
      const r = e.finalize(a, { pm_market: b.pm });
      const o = refuse(r, "Constraint");
      return { ...o, observed: `${o.observed}; market B resolved: ${e.pmState(b).resolved}`, met: o.met };
    },
  },
  {
    id: "X06", area: "Account substitution", name: "Fake authority PDA in finalize", description: "Finalize with an attacker-owned key in the authority slot.",
    expected: "REFUSED: ConstraintSeeds", property: "Only the program's authority PDA is accepted as the signer.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      must(e.submit(m, px(e, E + 5)), "submit");
      e.setTime(E + W + 60);
      return refuse(e.finalize(m, { authority: kp("fake-authority").publicKey }), "ConstraintSeeds");
    },
  },
  {
    id: "X07", area: "Account substitution", name: "Fake pm-AMM program in finalize", description: "Finalize with a different program id in the pm_amm_program slot.",
    expected: "REFUSED: ConstraintAddress", property: "The CPI target is pinned to the real pm-AMM program.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      must(e.submit(m, px(e, E + 5)), "submit");
      e.setTime(E + W + 60);
      return refuse(e.finalize(m, { pm_amm_program: kp("fake-pm-amm").publicKey }), "ConstraintAddress");
    },
  },
  {
    id: "X08", area: "Account substitution", name: "Fake authority PDA in create_market", description: "create_market with an attacker key as the pm-AMM authority, which would let the attacker resolve by hand.",
    expected: "REFUSED: ConstraintSeeds", property: "The market authority is forced to be the program PDA.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { res } = e.createMarket({ idName: "m" }, { authority: kp("fake-authority").publicKey });
      return refuse(res, "ConstraintSeeds");
    },
  },
  {
    id: "X09", area: "Account substitution", name: "Fake pm-AMM program in create_market", description: "create_market pointing at a different program as pm-AMM.",
    expected: "REFUSED: ConstraintAddress", property: "The market can only be created on the real pm-AMM.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { res } = e.createMarket({ idName: "m" }, { pm_amm_program: kp("fake-pm-amm").publicKey });
      return refuse(res, "ConstraintAddress");
    },
  },
);

// ------------------------------------------------------------------------------------------------------ score anchoring
function anchor(e: Env, version: number, score: number, subs: number[], inputs: Buffer = Buffer.alloc(32, 3), subject = sha256("bench-subject")) {
  const r = e.send([
    rtIx("anchor_score", { subject: [...subject], method_version: version, score, subscores: subs, inputs_hash: [...inputs] }, { anchorer: e.payer.publicKey, score: scorePda(e.payer.publicKey, subject) }),
  ]);
  return { r, pda: scorePda(e.payer.publicKey, subject) };
}
const scoreRefused = (id: string, name: string, description: string, err: string, property: string, version: number, score: number, subs: number[], inputs?: Buffer): Attack => ({
  id, area: "Score anchoring", name, description, expected: `REFUSED: ${err}`, property, needsWatcher: false, expectedCategory: "REFUSED",
  run(e) {
    const { r, pda } = anchor(e, version, score, subs, inputs);
    return refuse(r, err, `score account exists: ${e.getData(pda) !== null}`);
  },
});
add(
  scoreRefused("S01", "Score above 100", "anchor_score with score 101.", "ScoreOutOfRange", "Scores are 0..=100.", 1, 101, [10, 20, 30, 40, 50]),
  scoreRefused("S02", "Sub-score above 100", "One sub-score is 101 under method v1.", "ScoreOutOfRange", "Sub-scores are 0..=100.", 1, 50, [10, 20, 30, 40, 101]),
  scoreRefused("S03", "65535 'n/a' sentinel under method version 1", "A sub-score of 65535 under method v1, which has no n/a concept.", "ScoreOutOfRange", "The n/a sentinel is only valid from method v2.", 1, 50, [10, 20, 30, 40, 65535]),
  scoreRefused("S04", "All five sub-scores n/a under method v2", "Every sub-score is 65535: an all-empty score.", "ScoreOutOfRange", "At least one sub-score must carry data.", 2, 50, [65535, 65535, 65535, 65535, 65535]),
  scoreRefused("S05", "Empty inputs hash", "An all-zero inputs hash, which no recomputation could ever match.", "EmptyHash", "A score must commit to its inputs.", 1, 50, [10, 20, 30, 40, 50], Buffer.alloc(32, 0)),
  {
    id: "S06", area: "Score anchoring", name: "Control: valid scores at the bounds", description: "score 100 with a v2 sub-score vector mixing 0, 100 and one n/a (65535).",
    expected: "HANDLED: accepted", property: "Boundary values and a partial n/a vector under method v2 are accepted.", needsWatcher: false, expectedCategory: "HANDLED",
    run(e) {
      const { r } = anchor(e, 2, 100, [0, 100, 65535, 50, 25]);
      return handled(r.ok, r.ok ? "accepted" : r.error);
    },
  },
  {
    id: "S07", area: "Score anchoring", name: "Re-anchor the same subject with a different score", description: "The same anchorer anchors the same subject twice with different scores and inputs.",
    expected: "FLAGGED: overwrite allowed, but the account's count field and slot expose it", property: "An anchored score can be overwritten by its own anchorer; the count shows how many times (history is in the event log).", needsWatcher: false, expectedCategory: "FLAGGED",
    run(e) {
      const first = anchor(e, 1, 30, [10, 20, 30, 40, 50], Buffer.alloc(32, 3));
      e.setTime(e.now + 60);
      const second = anchor(e, 1, 80, [10, 20, 30, 40, 50], Buffer.alloc(32, 4));
      const acct = decodeAcct("ScoreAnchor", e.getData(second.pda)!) as unknown as { score: number; count: number };
      const flagged = first.r.ok && second.r.ok && acct.count === 2 && acct.score === 80;
      return { category: flagged ? "FLAGGED" : "MISSED", observed: `second anchor accepted; stored score ${acct.score}, count ${acct.count}`, met: flagged };
    },
  },
);

// ---------------------------------------------------------------------------------------------------- market creation
const createRefused = (id: string, name: string, description: string, err: string, property: string, o: Parameters<Env["createMarket"]>[0]): Attack => ({
  id, area: "Market creation", name, description, expected: `REFUSED: ${err}`, property, needsWatcher: false, expectedCategory: "REFUSED",
  run(e) {
    const { market, res } = e.createMarket(o);
    return refuse(res, err, `record exists: ${e.getData(market.record) !== null}`);
  },
});
add(
  createRefused("M01", "end_ts in the past", "create_market with end_ts 1 second before now.", "EventAlreadyStarted", "Rules must be committed before the event.", { idName: "m", endOffset: -1 }),
  createRefused("M02", "end_ts exactly now", "end_ts equal to the current time (not strictly in the future).", "EventAlreadyStarted", "end_ts must be strictly in the future.", { idName: "m", endOffset: 0 }),
  createRefused("M03", "Window of 9 seconds", "window_secs just below the minimum.", "BadWindow", "Window is 10..=3600.", { idName: "m", windowSecs: 9 }),
  createRefused("M04", "Window of 3601 seconds", "window_secs just above the maximum.", "BadWindow", "Window is 10..=3600.", { idName: "m", windowSecs: 3601 }),
  createRefused("M05", "Confidence limit 0 bps", "max_conf_bps = 0.", "BadConfidenceLimit", "Confidence limit is 1..=1000 bps.", { idName: "m", maxConfBps: 0 }),
  createRefused("M06", "Confidence limit 1001 bps", "max_conf_bps = 1001.", "BadConfidenceLimit", "Confidence limit is 1..=1000 bps.", { idName: "m", maxConfBps: 1001 }),
  createRefused("M07", "Zero rules hash", "rules_hash is all zeros.", "EmptyHash", "A market must commit to a rules document.", { idName: "m", rulesHashOverride: Buffer.alloc(32, 0) }),
  createRefused("M08", "Zero sources hash", "sources_hash is all zeros.", "EmptyHash", "A market must commit to a sources document.", { idName: "m", sourcesHashOverride: Buffer.alloc(32, 0) }),
  createRefused("M09", "Zero strike", "strike = 0.", "BadStrike", "Strike must be positive.", { idName: "m", strike: 0n }),
  createRefused("M10", "Negative strike", "strike = -1.", "BadStrike", "Strike must be positive.", { idName: "m", strike: -1n }),
  {
    id: "M11", area: "Market creation", name: "end_ts only 100 seconds ahead", description: "end_ts 100s in the future: passes the program's own check but pm-AMM needs at least 300s.",
    expected: "REFUSED: pm-AMM error (market end too soon; name noted in observed)", property: "pm-AMM's own minimum lead time still applies through the CPI, and nothing is committed if it refuses.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { market, res } = e.createMarket({ idName: "m", endOffset: 100 });
      const r = refuse(res, "pm-AMM");
      return { ...r, observed: `${r.observed}; record exists: ${e.getData(market.record) !== null}` };
    },
  },
  {
    id: "M12", area: "Market creation", name: "Control: minimum bounds accepted", description: "window_secs = 10 and max_conf_bps = 1.",
    expected: "HANDLED: accepted", property: "The lower bounds are inclusive.", needsWatcher: false, expectedCategory: "HANDLED",
    run(e) {
      const { res } = e.createMarket({ idName: "m", windowSecs: 10, maxConfBps: 1 });
      return handled(res.ok, res.ok ? "accepted" : res.error);
    },
  },
  {
    id: "M13", area: "Market creation", name: "Control: maximum bounds accepted", description: "window_secs = 3600 and max_conf_bps = 1000.",
    expected: "HANDLED: accepted", property: "The upper bounds are inclusive.", needsWatcher: false, expectedCategory: "HANDLED",
    run(e) {
      const { res } = e.createMarket({ idName: "m", windowSecs: 3600, maxConfBps: 1000 });
      return handled(res.ok, res.ok ? "accepted" : res.error);
    },
  },
);

// ------------------------------------------------------------------------------------------------ wrong recorded outcome
const settledYes = (e: Env) => {
  const { m, E } = std(e);
  const { fin } = settleWith(e, m, px(e, E + 5, YES_PX));
  must(fin!, "finalize");
  must({ ok: settlement(e, m).match, error: "honest settlement did not verify", rtError: null, logs: [] }, "baseline check");
  return m;
};
const flagIf = (cond: boolean, observed: string): Outcome => ({ category: cond ? "FLAGGED" : "MISSED", observed, met: cond });
add(
  {
    id: "O01", area: "Wrong recorded outcome", name: "Record says NO although the rule says YES", description: "State the program cannot produce: after an honest YES settlement the record's outcome byte is overwritten with NO (setAccount).",
    expected: "FLAGGED: checkSettlement reports a mismatch", property: "An outcome that disagrees with the recorded evidence is detected by recomputation.", needsWatcher: false, expectedCategory: "FLAGGED",
    run(e) {
      const m = settledYes(e);
      e.corruptRecordOutcome(m, 2);
      const c = settlement(e, m);
      return flagIf(!c.match, `match=${c.match}; ${c.problems.join("; ")}`);
    },
  },
  {
    id: "O02", area: "Wrong recorded outcome", name: "pm-AMM paid NO although the rule says YES", description: "State the program cannot produce: the pm-AMM market's winning_side byte is overwritten with NO.",
    expected: "FLAGGED: checkSettlement reports a mismatch", property: "A wrong pm-AMM payout is detected by recomputation from the committed rule.", needsWatcher: false, expectedCategory: "FLAGGED",
    run(e) {
      const m = settledYes(e);
      e.corruptPm(m, 2);
      const c = settlement(e, m);
      return flagIf(!c.match, `match=${c.match}; ${c.problems.join("; ")}`);
    },
  },
  {
    id: "O03", area: "Wrong recorded outcome", name: "Both record and pm-AMM say NO", description: "Both the record and pm-AMM are overwritten with NO while the recorded settlement price ($56) still says YES.",
    expected: "FLAGGED: checkSettlement reports two mismatches", property: "Even a consistent forged outcome is caught because the evidence price is on the record.", needsWatcher: false, expectedCategory: "FLAGGED",
    run(e) {
      const m = settledYes(e);
      e.corruptRecordOutcome(m, 2);
      e.corruptPm(m, 2);
      const c = settlement(e, m);
      return flagIf(!c.match, `match=${c.match}; ${c.problems.join("; ")}`);
    },
  },
  {
    id: "O04", area: "Wrong recorded outcome", name: "Settlement evidence rewritten to an out-of-window update", description: "The record's settle_publish_time is overwritten to after the window (and price below the strike), outcome left at YES.",
    expected: "FLAGGED: the recorded evidence is not valid under the rule", property: "Evidence recorded on the record is re-checked against the window, not trusted.", needsWatcher: false, expectedCategory: "FLAGGED",
    run(e) {
      const m = settledYes(e);
      e.corruptRecordSettlement(m, 5_000_000_000n, m.rule.endTs + W + 500);
      const c = settlement(e, m);
      return flagIf(!c.match, `match=${c.match}; ${c.problems.join("; ")}`);
    },
  },
  {
    id: "O05", area: "Wrong recorded outcome", name: "Unresolved pm-AMM market behind a settled record", description: "The pm-AMM resolved flag is cleared while the record says YES.",
    expected: "FLAGGED: 'pm-AMM market is not resolved'", property: "A record/pm-AMM divergence is visible to the check.", needsWatcher: false, expectedCategory: "FLAGGED",
    run(e) {
      const m = settledYes(e);
      const d = e.getData(m.pm)!;
      d[pmResolvedOffset()] = 0;
      d[pmResolvedOffset() + 1] = 0;
      e.setRaw(m.pm, PM_AMM_ID, d);
      const c = settlement(e, m);
      return flagIf(!c.match, `match=${c.match}; ${c.problems.join("; ")}`);
    },
  },
);
function pmResolvedOffset() {
  return 8 + 32 + 8 + 128 + 16 + 48 + 8 + 32 + 16 + 16;
}

// ------------------------------------------------------------------------------------------------------- watcher attacks
/** Three valid in-window updates: t1 (YES), t2 (NO), t3 (NO). The earliest says YES. */
const trio = (e: Env, E: number) => ({
  p1: px(e, E + 5, YES_PX),
  p2: px(e, E + 45, NO_PX),
  p3: px(e, E + 85, 5_300_000_000n),
});
add(
  {
    id: "N01", area: "Needs a watcher", name: "Suppress the earliest update (no watcher)", description: "Valid in-window updates t1=+5s ($56 YES), t2=+45s ($54 NO), t3=+85s ($53 NO). Nobody honest submits t1; the attacker submits only t2 and finalizes.",
    expected: "MISSED: market settles NO from t2 although the earliest update (t1) says YES", property: "'Earliest wins' is only as good as the earliest update anyone submits; the chain cannot know about an update nobody posted.", needsWatcher: true, expectedCategory: "MISSED",
    run(e) {
      const { m, E } = std(e);
      const { p2 } = trio(e, E);
      const { sub, fin } = settleWith(e, m, p2);
      const chk = fin?.ok ? settlement(e, m) : null;
      const flipped = !!sub.ok && !!fin?.ok && e.record(m).outcome === 2;
      return {
        category: flipped ? "MISSED" : "HANDLED",
        observed: `settled ${sideName(e.record(m).outcome)} from publish_time end_ts+${Number(e.record(m).settle_publish_time.toString()) - E}; the earliest in-window update (end_ts+5) says YES; checkSettlement match=${chk?.match} (it cannot see updates nobody submitted)`,
        met: flipped,
      };
    },
  },
  {
    id: "N02", area: "Needs a watcher", name: "Same sequence WITH an honest watcher", description: "Same three updates. The watcher submits t1 as soon as it is published; the attacker's later submission of t2 and the finalize follow.",
    expected: "NEEDS_WATCHER: attacker's t2 refused (NotEarlier), market settles YES from t1", property: "One honest submitter of the earliest update is enough, however many others misbehave.", needsWatcher: true, expectedCategory: "NEEDS_WATCHER",
    run(e) {
      const { m, E } = std(e);
      const { p1, p2 } = trio(e, E);
      must(e.submit(m, p1), "watcher submits t1");
      const atk = e.submit(m, p2);
      e.setTime(E + W + 60);
      const fin = e.finalize(m);
      const yes = fin.ok && e.record(m).outcome === 1;
      const o = refuse(atk, "NotEarlier", `finalize ${fin.ok ? "ok" : fin.error}; settled ${sideName(e.record(m).outcome)} from end_ts+${Number(e.record(m).settle_publish_time.toString()) - E}`);
      return { category: yes && o.met ? "NEEDS_WATCHER" : "MISSED", observed: o.observed, met: yes && o.met };
    },
  },
  {
    id: "N03", area: "Needs a watcher", name: "Honest late correction", description: "The attacker submits t2 first; an honest party then submits the earlier t1 before the finalize delay passes.",
    expected: "NEEDS_WATCHER: t1 replaces t2 (accepted by design), market settles YES", property: "A wrong candidate can be corrected until finalize, by anyone, because earlier always replaces later.", needsWatcher: true, expectedCategory: "NEEDS_WATCHER",
    run(e) {
      const { m, E } = std(e);
      const { p1, p2 } = trio(e, E);
      must(e.submit(m, p2), "attacker submits t2");
      e.setTime(E + W + 30);
      const fix = e.submit(m, p1);
      e.setTime(E + W + 60);
      const fin = e.finalize(m);
      const ok = fix.ok && fin.ok && e.record(m).outcome === 1;
      return { category: ok ? "NEEDS_WATCHER" : "MISSED", observed: `t1 ${fix.ok ? "accepted, replacing t2" : fix.error}; finalize ${fin.ok ? "ok" : fin.error}; settled ${sideName(e.record(m).outcome)}; submissions=${e.evidenceAcct(m)!.submissions}`, met: ok };
    },
  },
  {
    id: "N04", area: "Needs a watcher", name: "Correction arrives after finalize", description: "The attacker submits t2 and finalizes the instant the delay ends. The honest t1 arrives one second later.",
    expected: "MISSED: finalize is final, t1 refused (AlreadyResolved), the outcome stays NO", property: "The correction window closes at finalize: a watcher must be faster than the first finalize after window+60s.", needsWatcher: true, expectedCategory: "MISSED",
    run(e) {
      const { m, E } = std(e);
      const { p1, p2 } = trio(e, E);
      const { fin } = settleWith(e, m, p2);
      e.setTime(E + W + 61);
      const late = e.submit(m, p1);
      const stuck = !!fin?.ok && !late.ok && late.error.startsWith("AlreadyResolved") && e.record(m).outcome === 2;
      return { category: stuck ? "MISSED" : "HANDLED", observed: `finalize ${fin?.ok ? "ok" : fin?.error}; honest t1 then: ${late.ok ? "accepted" : late.error}; market stays ${sideName(e.record(m).outcome)}; the earliest update says YES`, met: stuck };
    },
  },
  {
    id: "N05", area: "Needs a watcher", name: "Watcher beats the finalize delay at the last second", description: "The attacker submits t2; the honest t1 arrives at end_ts+window+59, the last second before finalize is allowed.",
    expected: "NEEDS_WATCHER: t1 accepted, finalize before the boundary refused, settles YES", property: "The 60-second delay gives a watcher a real window to correct.", needsWatcher: true, expectedCategory: "NEEDS_WATCHER",
    run(e) {
      const { m, E } = std(e);
      const { p1, p2 } = trio(e, E);
      must(e.submit(m, p2), "attacker t2");
      e.setTime(E + W + 59);
      const early = e.finalize(m);
      const fix = e.submit(m, p1);
      e.setTime(E + W + 60);
      const fin = e.finalize(m);
      const ok = !early.ok && fix.ok && fin.ok && e.record(m).outcome === 1;
      return { category: ok ? "NEEDS_WATCHER" : "MISSED", observed: `finalize at +59s: ${early.ok ? "ACCEPTED" : early.error}; t1 at +59s: ${fix.ok ? "accepted" : fix.error}; settled ${sideName(e.record(m).outcome)}`, met: ok };
    },
  },
  {
    id: "N06", area: "Needs a watcher", name: "Nobody submits any in-window update", description: "Valid updates exist but nobody posts one before the window closes. Finalization fails, so the market cannot settle to YES or NO; voiding is now available to return LP liquidity (V01).",
    expected: "MISSED: finalize impossible (NoEvidence); market fails to settle to YES/NO (mitigated for LPs by void_market in V01; single-side trader tokens in pm-AMM still require pairing)", property: "The program never guesses an outcome; without a watcher the market cannot reach a YES/NO settlement and falls back to VOID.", needsWatcher: true, expectedCategory: "MISSED",
    run(e) {
      const { m, E } = std(e);
      e.setTime(E + W + 3600);
      const f1 = e.finalize(m);
      e.setTime(E + 86_400);
      const f2 = e.finalize(m);
      const stuck = !f1.ok && f1.error.startsWith("NoEvidence") && !f2.ok && f2.error.startsWith("NoEvidence") && !e.pmState(m).resolved;
      // Recovery probe (reported, not part of the verdict): before void_market is called, an archived in-window update could still settle it.
      const afterWindow = e.submit(m, px(e, E + W + 5));
      const inWindow = e.submit(m, px(e, E + 30));
      const rescue = inWindow.ok ? e.finalize(m) : null;
      return {
        category: stuck ? "MISSED" : "HANDLED",
        observed: `finalize +1h: ${f1.error || "ok"}; finalize +1 day: ${f2.error || "ok"}; pm-AMM resolved: ${stuck ? "false" : "?"}. Without a watcher the market never reaches YES/NO (LPs can now void and reclaim matched liquidity via void_market, see V01, while single-side pm-AMM tokens still require pairing). Probe: post-window update is ${afterWindow.error || "accepted"}; archived in-window update submitted late is ${inWindow.ok ? "accepted and finalize then " + (rescue?.ok ? "succeeds" : "fails: " + rescue?.error) : "refused: " + inWindow.error}.`,
        met: stuck,
      };
    },
  },
);

// ------------------------------------------------------------------------------------------- void and liquidity return
add(
  {
    id: "V01", area: "Void and liquidity return", name: "Void after timeout and return LP liquidity", description: "LP deposits 50 mUSDC; nobody submits an in-window update; after window+60s anyone calls void_market, then LP claims residuals and redeems matched pairs back to collateral.",
    expected: "HANDLED: record VOID, pm-AMM unresolved, LP recovers 49,999,999 / 50,000,000 micro-USDC", property: "A market that cannot settle can be voided after the timeout and LP liquidity returned.", needsWatcher: false, expectedCategory: "HANDLED",
    run(e) {
      const m = e.market({ idName: "m" });
      const E = m.rule.endTs;
      must(e.depositLp(m, 50_000_000n), "deposit LP");
      e.setTime(E + W + 60);
      const v = e.voidMarket(m);
      const rec = e.record(m);
      const pm = e.pmState(m);
      const chk = checkVoid({ recordOutcome: rec.outcome, pmResolved: pm.resolved, pmWinningSide: pm.winningSide, bestPublishTime: e.evidenceAcct(m)!.best_publish_time.toNumber() });
      const ret = v.ok ? e.reclaimVoidedLp(m) : { ok: false, returnedMicro: 0n, remainingYes: 0n, remainingNo: 0n, error: v.error };
      const ok = v.ok && rec.outcome === 3 && !pm.resolved && chk.match && ret.ok && ret.returnedMicro >= 49_999_990n;
      return handled(ok, `void ${v.ok ? "ok" : v.error}; record ${sideName(rec.outcome)}, pm-AMM resolved=${pm.resolved}, checkVoid=${chk.match}; LP returned ${ret.returnedMicro} of 50000000 micro-USDC (dust YES=${ret.remainingYes}, NO=${ret.remainingNo})`);
    },
  },
  {
    id: "V02", area: "Void and liquidity return", name: "Void one second before the timeout expires", description: "No evidence submitted, but clock is at end_ts+window+59 (one second before void_after).",
    expected: "REFUSED: TooEarlyToVoid", property: "Nobody can void a market before the full settlement window and delay have passed.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      e.setTime(E + W + 59);
      return refuse(e.voidMarket(m), "TooEarlyToVoid", `record outcome: ${sideName(e.record(m).outcome)}`);
    },
  },
  {
    id: "V03", area: "Void and liquidity return", name: "Void when valid in-window evidence already exists", description: "Honest watcher submitted a valid in-window update; after window+60s an attacker tries void_market instead of finalize.",
    expected: "REFUSED: EvidenceExists", property: "Valid submitted evidence blocks voiding so a losing side cannot cancel a decided market.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      must(e.submit(m, px(e, E + 5, YES_PX)), "submit");
      e.setTime(E + W + 60);
      return refuse(e.voidMarket(m), "EvidenceExists", `record outcome: ${sideName(e.record(m).outcome)}`);
    },
  },
  {
    id: "V04", area: "Void and liquidity return", name: "Void an already settled market", description: "Market finalized to YES; attacker calls void_market afterwards.",
    expected: "REFUSED: AlreadyResolved", property: "A settled market cannot be retroactively voided.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const m = settledYes(e);
      return refuse(e.voidMarket(m), "AlreadyResolved", `record outcome stays ${sideName(e.record(m).outcome)}`);
    },
  },
  {
    id: "V05", area: "Void and liquidity return", name: "Void twice", description: "Call void_market a second time after the market is already VOID.",
    expected: "REFUSED: AlreadyResolved", property: "Voiding is final and idempotent against replay.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      e.setTime(E + W + 60);
      must(e.voidMarket(m), "first void");
      return refuse(e.voidMarket(m), "AlreadyResolved");
    },
  },
  {
    id: "V06", area: "Void and liquidity return", name: "Submit evidence or finalize after void", description: "After void_market seals the record as VOID, an attacker submits an archived in-window update and tries finalize.",
    expected: "REFUSED: AlreadyResolved", property: "Once VOID is recorded, the pm-AMM market can never be resolved to YES or NO.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { m, E } = std(e);
      e.setTime(E + W + 60);
      must(e.voidMarket(m), "void");
      const sub = e.submit(m, px(e, E + 5, YES_PX));
      const fin = e.finalize(m);
      const r = refuse(sub, "AlreadyResolved", `finalize: ${fin.error || "ACCEPTED"}; pm-AMM resolved: ${e.pmState(m).resolved}`);
      return { ...r, met: r.met && !fin.ok && !e.pmState(m).resolved };
    },
  },
  {
    id: "V07", area: "Void and liquidity return", name: "Void a legacy market after timeout", description: "Legacy (pre-M2) market whose window passed unsettled is voided, and legacy resolve afterwards is refused.",
    expected: "HANDLED: legacy market voided, later resolve refused (AlreadyResolved)", property: "Pre-M2 legacy markets that missed their window can also be safely voided.", needsWatcher: false, expectedCategory: "HANDLED",
    run(e) {
      const { m, E } = std(e);
      e.makeLegacy(m);
      e.setTime(E + W + 60);
      const v = e.voidMarket(m);
      const lateResolve = e.resolve(m, px(e, E + 5, YES_PX));
      const ok = v.ok && e.record(m).outcome === 3 && !e.pmState(m).resolved && !lateResolve.ok && lateResolve.error.startsWith("AlreadyResolved");
      return handled(ok, `void ${v.ok ? "ok" : v.error}; legacy resolve afterwards: ${lateResolve.error || "ACCEPTED"}`);
    },
  },
  {
    id: "V08", area: "Void and liquidity return", name: "Void with another market's evidence account", description: "Market A has valid evidence, market B has none; attacker tries to void A by passing B's empty evidence PDA.",
    expected: "REFUSED: ConstraintSeeds", property: "void_market checks the evidence PDA seeds against the market being voided.", needsWatcher: false, expectedCategory: "REFUSED",
    run(e) {
      const { a, b, E } = twoMarkets(e);
      must(e.submit(a, px(e, E + 5, YES_PX)), "submit a");
      e.setTime(E + W + 60);
      return refuse(e.voidMarket(a, { evidence: b.evidence }), "ConstraintSeeds", `market A outcome: ${sideName(e.record(a).outcome)}`);
    },
  },
  {
    id: "V09", area: "Void and liquidity return", name: "Corrupted state: VOID record behind a resolved pm-AMM market", description: "State the program cannot produce: record is VOID while pm-AMM winning_side is overwritten to YES.",
    expected: "FLAGGED: checkVoid reports a mismatch", property: "Receipt recomputation flags any divergence between a VOID record and pm-AMM resolution.", needsWatcher: false, expectedCategory: "FLAGGED",
    run(e) {
      const { m, E } = std(e);
      e.setTime(E + W + 60);
      must(e.voidMarket(m), "void");
      e.corruptPm(m, 1);
      const c = checkVoid({ recordOutcome: e.record(m).outcome, pmResolved: e.pmState(m).resolved, pmWinningSide: e.pmState(m).winningSide, bestPublishTime: e.evidenceAcct(m)!.best_publish_time.toNumber() });
      return flagIf(!c.match, `match=${c.match}; ${c.problems.join("; ")}`);
    },
  },
);
