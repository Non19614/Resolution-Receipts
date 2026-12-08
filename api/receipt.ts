/**
 * GET /api/receipt/<market>  (also accepts /api/receipt?market=<market>)
 *
 * Zero-dependency Vercel serverless function (only node:crypto + fetch + Buffer) so
 * cold starts stay fast and never trip ESM/JSON bundling issues.
 * Reads Record, Evidence, pm-AMM Market, and ProgramData directly from Solana devnet
 * via JSON-RPC, decodes exact Borsh offsets, and recomputes every receipt check.
 */
import { createHash } from "node:crypto";

const ORIGIN = "https://resolution-trust.vercel.app";
const DEFAULT_RPC = process.env.RT_RPC_URL ?? "https://api.devnet.solana.com";
const PROGRAM_ID = "GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP";
const AUTHORITY_PDA = "6gHUw4ShktfWy6hwA2NC5G2YbnLkrei9B44iRtgoxmxe";
const PM_AMM_ID = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";
const PYTH_RECEIVER_ID = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ";
const RECORD_SIZE = 296;
const EVIDENCE_SIZE = 114;
const FINALIZE_DELAY_SECS = 60;
const VOID_DELAY_SECS = 60;
const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const KEEPERS = new Set([
  "HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6",
  "BhEhgQG5uwFwF4dv8ApSYcFo8LpAFFYqCdzneW7te1iu",
]);
const BUILDER = "GM432sJmbdsrr4nDFKtPVQeoE7Xss6vXLKmS4hz2iYGM";

const FEEDS: Record<string, { name: string; push: string }> = {
  ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d: { name: "SOL/USD", push: "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE" },
  e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43: { name: "BTC/USD", push: "4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo" },
  ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace: { name: "ETH/USD", push: "42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC" },
  "765d2ba906dbc32ca17cc11f5310a89e9ee1f6420508c63861f2f8ba4ee34bb2": { name: "XAU/USD", push: "2uPQGpm8X4ZkxMHxrAW1QuhXcse1AHEgPih6Xp9NuEWW" },
  "0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996": { name: "JUP/USD", push: "7dbob1psH1iZBS7qPsm3Kwbf5DzSXK8Jyg31CTgTnxH5" },
  "0bbf28e9a841a1cc788f6a361b17ca072d0ea3098a1e5df1c3922d06719579ff": { name: "PYTH/USD", push: "8vjchtMuJNY4oFQdTi8yCe6mhCaNBFaUbktT482TpLPS" },
};

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function toBase58(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) + BigInt(b);
  let out = "";
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b === 0) out = "1" + out;
    else break;
  }
  return out || "1";
}

const sha256Hex = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
const iso = (t: number) => new Date(t * 1000).toISOString().replace(".000Z", "Z");

function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(canonicalJson).join(",") + "]";
  const keys = Object.keys(v as Record<string, unknown>)
    .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
    .sort();
  return "{" + keys.map((k) => `${JSON.stringify(k)}:${canonicalJson((v as Record<string, unknown>)[k])}`).join(",") + "}";
}

function readI128LE(buf: Buffer, offset: number): bigint {
  const lo = buf.readBigUInt64LE(offset);
  const hi = buf.readBigInt64LE(offset + 8);
  return (hi << 64n) | lo;
}

const POW48 = 2 ** 48;
function i80f48ToNumber(raw: bigint): number {
  return Number(raw) / POW48;
}

function normPdf(u: number): number {
  return Math.exp(-0.5 * u * u) / Math.sqrt(2 * Math.PI);
}

// Abramowitz & Stegun 7.1.26 erf approximation (< 1.5e-7 max error)
function normCdf(u: number): number {
  const sign = u < 0 ? -1 : 1;
  const x = Math.abs(u) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly = (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t);
  const erf = 1 - poly * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

function solveUFromY(yTarget: number, lEff: number): number {
  let lo = -12, hi = 12;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    const val = lEff * (mid * normCdf(mid) + normPdf(mid));
    if (val < yTarget) lo = mid; else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function solveUFromX(xTarget: number, lEff: number): number {
  // x(u) = L * (u * Phi(u) + phi(u) - u) is strictly decreasing in u
  let lo = -12, hi = 12;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    const val = lEff * (mid * normCdf(mid) + normPdf(mid) - mid);
    if (val > xTarget) lo = mid; else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function estimateBuyOutput(reserveYes: number, reserveNo: number, lEff: number, amountIn: number, side: "yes" | "no"): number {
  if (lEff <= 0 || amountIn <= 0) return 0;
  if (side === "yes") {
    const yNew = reserveNo + amountIn;
    const u = solveUFromY(yNew, lEff);
    const xNew = lEff * (u * normCdf(u) + normPdf(u) - u);
    return Math.max(0, amountIn + (reserveYes - xNew));
  }
  const xNew = reserveYes + amountIn;
  const u = solveUFromX(xNew, lEff);
  const yNew = lEff * (u * normCdf(u) + normPdf(u));
  return Math.max(0, amountIn + (reserveNo - yNew));
}

function formatTicketUtc(endTs: number): string {
  const s = new Date(endTs * 1000).toISOString();
  const date = s.slice(0, 10), hhmm = s.slice(11, 16), secs = s.slice(17, 19);
  return secs === "00" ? `${date} ${hhmm} UTC` : `${date} ${hhmm}:${secs} UTC`;
}

function strikeString(strike: bigint, expo: number): string {
  if (expo >= 0) return (strike * 10n ** BigInt(expo)).toString();
  const neg = strike < 0n;
  const s = (neg ? -strike : strike).toString().padStart(-expo + 1, "0");
  const cut = s.length + expo;
  return `${neg ? "-" : ""}${s.slice(0, cut)}.${s.slice(cut)}`;
}

function priceString(price: bigint, expo: number): string {
  return (Number(price) * 10 ** expo).toFixed(Math.min(8, Math.max(2, -expo > 4 ? 4 : -expo)));
}

function rulesText(rule: { feedId: string; feedName: string; strike: bigint; strikeExpo: number; endTs: number; windowSecs: number; maxConfBps: number }, version: 1 | 2): string {
  const start = iso(rule.endTs), end = iso(rule.endTs + rule.windowSecs);
  const strike = strikeString(rule.strike, rule.strikeExpo);
  if (version === 1) {
    return [
      "Resolution Trust rules v1",
      `Question: Will ${rule.feedName} be above $${strike} at ${start}?`,
      `Resolves YES if and only if a fully verified Pyth price update for feed 0x${rule.feedId} (${rule.feedName}), with publish_time from ${rule.endTs} (${start}) to ${rule.endTs + rule.windowSecs} (${end}) inclusive, has price strictly greater than ${rule.strike} x 10^${rule.strikeExpo} and a confidence interval no wider than ${rule.maxConfBps} bps of its price. Otherwise it resolves NO.`,
      `The first such update submitted to the Resolution Trust program (${PROGRAM_ID}) settles the market. Anyone may submit it. No person can choose or change the outcome, and these rules cannot be edited after commitment.`,
    ].join("\n");
  }
  return [
    "Resolution Trust rules v2",
    `Question: Will ${rule.feedName} be above $${strike} at ${start}?`,
    `Candidate evidence: a fully verified Pyth price update for feed 0x${rule.feedId} (${rule.feedName}), with publish_time from ${rule.endTs} (${start}) to ${rule.endTs + rule.windowSecs} (${end}) inclusive, and a confidence interval no wider than ${rule.maxConfBps} bps of its price.`,
    `Selection: the candidate with the earliest publish_time wins. Anyone may submit candidates to the Resolution Trust program (${PROGRAM_ID}); a submission replaces the recorded candidate only if its publish_time is strictly earlier, and a later or equal one is refused.`,
    `Outcome: the market resolves YES if and only if the winning candidate's price is strictly greater than ${rule.strike} x 10^${rule.strikeExpo}. Otherwise it resolves NO.`,
    `Finalization: anyone may finalize once ${rule.windowSecs + FINALIZE_DELAY_SECS} seconds have passed since ${start}, and only if at least one candidate was submitted. No person can choose or change the outcome, and these rules cannot be edited after commitment.`,
  ].join("\n");
}

function sourcesHashHex(rule: { feedId: string; feedName: string; windowSecs: number; maxConfBps: number }, version: 1 | 2): string {
  const doc = {
    version,
    sources: [
      {
        kind: "pyth-price-feed",
        feedId: `0x${rule.feedId}`,
        feedName: rule.feedName,
        receiverProgram: PYTH_RECEIVER_ID,
        pushAccount: FEEDS[rule.feedId]?.push ?? null,
        verification: "full",
      },
    ],
    settlementProgram: PROGRAM_ID,
    marketProgram: PM_AMM_ID,
  };
  return sha256Hex(canonicalJson(doc));
}

function evaluateRule(
  rule: { feedId: string; strike: bigint; strikeExpo: number; endTs: number; windowSecs: number; maxConfBps: number },
  px: { feedId: string; price: bigint; conf: bigint; expo: number; publishTime: number },
): { ok: true; yes: boolean } | { ok: false; reason: string } {
  if (px.feedId !== rule.feedId) return { ok: false, reason: "wrong feed" };
  if (px.publishTime < rule.endTs) return { ok: false, reason: "before window" };
  if (px.publishTime > rule.endTs + rule.windowSecs) return { ok: false, reason: "after window" };
  if (px.price <= 0n) return { ok: false, reason: "non-positive price" };
  if (px.conf * 10_000n > px.price * BigInt(rule.maxConfBps)) return { ok: false, reason: "confidence too wide" };
  const d = px.expo - rule.strikeExpo;
  let lhs = px.price, rhs = rule.strike;
  if (d >= 0) lhs = px.price * 10n ** BigInt(d);
  else rhs = rule.strike * 10n ** BigInt(-d);
  return { ok: true, yes: lhs > rhs };
}

export interface DecodedChainAccounts {
  market: string;
  recordBuf: Buffer;
  evidenceBuf: Buffer | null;
  pmBuf: Buffer | null;
  upgradeAuthority: string | null;
}

export interface ReceiptCheck {
  id: string;
  group: "commitment" | "authority" | "settlement";
  label: string;
  ok: boolean;
  detail: string;
  verify: string;
}

export interface ReceiptApiResponse {
  schema: "resolution-receipt/v1";
  cluster: "devnet";
  programId: string;
  upgradeAuthority: string | null;
  recomputedAt: number;
  verified: boolean;
  market: string;
  name: string;
  question: string;
  flow: "earliest-wins" | "legacy";
  phase: "before-event" | "window-open" | "awaiting-finalize" | "finalizable" | "settled" | "voided" | "stuck";
  phaseText: string;
  rule: {
    feedId: string;
    feedName: string;
    strike: string;
    strikeExpo: number;
    endTs: number;
    windowSecs: number;
    maxConfBps: number;
  };
  settled: null | { outcome: "YES" | "NO"; price: string; publishTime: number; settler: string; settlerKind: "keeper" | "builder" | "other" };
  voided: null | { settler: string; settlerKind: "keeper" | "builder" | "other"; slot: number };
  ticket: {
    costUsdc: number;
    yesPrice: number | null;
    yes: string | null;
    no: string | null;
    summary: string;
  };
  checks: ReceiptCheck[];
  failing: string[];
  urls: {
    market: string;
    receipt: string;
    api: string;
  };
  trustNote: string;
}

export function recomputeReceiptFromBuffers(acc: DecodedChainAccounts, now: number, costUsdc = 2): ReceiptApiResponse {
  const r = acc.recordBuf;
  const rulesHashOnChain = r.subarray(80, 112).toString("hex");
  const sourcesHashOnChain = r.subarray(112, 144).toString("hex");
  const feedId = r.subarray(144, 176).toString("hex");
  const feedName = FEEDS[feedId]?.name ?? "unknown feed";
  const strike = r.readBigInt64LE(176);
  const strikeExpo = r.readInt32LE(184);
  const endTs = Number(r.readBigInt64LE(188));
  const windowSecs = r.readUInt32LE(196);
  const maxConfBps = r.readUInt16LE(200);
  const committedTs = Number(r.readBigInt64LE(202));
  const committedSlot = Number(r.readBigUInt64LE(210));
  const outcome = r.readUInt8(218);
  const settlePrice = r.readBigInt64LE(219);
  const settleConf = r.readBigUInt64LE(227);
  const settleExpo = r.readInt32LE(235);
  const settlePublishTime = Number(r.readBigInt64LE(239));
  const settleSlot = Number(r.readBigUInt64LE(255));
  const settler = toBase58(r.subarray(263, 295));

  const ev = acc.evidenceBuf && acc.evidenceBuf.length >= EVIDENCE_SIZE
    ? { bestPublishTime: Number(acc.evidenceBuf.readBigInt64LE(40)) }
    : null;
  const pm = acc.pmBuf && acc.pmBuf.length >= 314
    ? {
        authority: toBase58(acc.pmBuf.subarray(8, 40)),
        startTs: Number(acc.pmBuf.readBigInt64LE(176)),
        endTs: Number(acc.pmBuf.readBigInt64LE(184)),
        lZero: readI128LE(acc.pmBuf, 192),
        reserveYes: readI128LE(acc.pmBuf, 208),
        reserveNo: readI128LE(acc.pmBuf, 224),
        lastAccrualTs: Number(acc.pmBuf.readBigInt64LE(240)),
        resolved: acc.pmBuf.readUInt8(312) === 1,
        winningSide: acc.pmBuf.readUInt8(313),
      }
    : null;

  const flow: "earliest-wins" | "legacy" = ev ? "earliest-wins" : "legacy";
  const version: 1 | 2 = ev ? 2 : 1;
  const rule = { feedId, feedName, strike, strikeExpo, endTs, windowSecs, maxConfBps };
  const strikeStr = strikeString(strike, strikeExpo);
  const name = `${feedName} > $${strikeStr} at ${iso(endTs)}`;
  const question = `Will ${feedName} be above $${strikeStr} at ${iso(endTs)}?`;
  const windowEnd = endTs + windowSecs;
  const finalizeAt = windowEnd + FINALIZE_DELAY_SECS;
  const voidAt = windowEnd + VOID_DELAY_SECS;
  const best = ev ? ev.bestPublishTime : 0;

  let phase: ReceiptApiResponse["phase"];
  let phaseText: string;
  if (outcome === 1 || outcome === 2) {
    phase = "settled";
    phaseText = `Settled as ${outcome === 1 ? "YES" : "NO"} on Pyth ${priceString(settlePrice, settleExpo)} published ${iso(settlePublishTime)}.`;
  } else if (outcome === 3) {
    phase = "voided";
    phaseText = `Voided on-chain at slot ${settleSlot} after no valid Pyth update landed in the window; LPs can reclaim matched liquidity.`;
  } else if (now < endTs) {
    phase = "before-event";
    phaseText = `The event is in ${endTs - now}s.`;
  } else if (now <= windowEnd) {
    phase = "window-open";
    phaseText = best ? `Settlement window open; earliest recorded update is ${iso(best)}.` : `Settlement window open for ${windowEnd - now}s; waiting for a Pyth update.`;
  } else if (ev && best > 0 && now < finalizeAt) {
    phase = "awaiting-finalize";
    phaseText = `Earliest recorded update is ${iso(best)}; finalizes in ${finalizeAt - now}s.`;
  } else if (ev && best > 0) {
    phase = "finalizable";
    phaseText = `Earliest recorded update is ${iso(best)}; ready to finalize.`;
  } else {
    phase = "stuck";
    phaseText = now >= voidAt
      ? "The settlement window passed with no valid Pyth update; anyone can void the market so LPs can reclaim matched liquidity."
      : `The settlement window passed with no valid Pyth update; voiding opens in ${voidAt - now}s.`;
  }

  const rebuiltRulesHash = sha256Hex(rulesText(rule, version));
  const rebuiltSourcesHash = sourcesHashHex(rule, version);
  const key = acc.market;
  const sideName = (s: number) => (s === 1 ? "YES" : s === 2 ? "NO" : s === 3 ? "VOID" : "UNRESOLVED");
  const settlerKind = (pk: string): "keeper" | "builder" | "other" =>
    KEEPERS.has(pk) ? "keeper" : pk === BUILDER ? "builder" : "other";

  const checks: ReceiptCheck[] = [
    {
      id: "committed-before-event",
      group: "commitment",
      label: "The rules were committed before the event",
      ok: committedTs < endTs,
      detail: `committed ${endTs - committedTs}s before the event (slot ${committedSlot})`,
      verify: `npm run verify -- ${key}`,
    },
    {
      id: "rules-hash",
      group: "commitment",
      label: "The committed rules hash matches the rules rebuilt from the on-chain rule",
      ok: rebuiltRulesHash === rulesHashOnChain,
      detail: `rules text v${version} rebuilt from the enforced parameters hashes to ${rebuiltRulesHash.slice(0, 16)}…; committed ${rulesHashOnChain.slice(0, 16)}…`,
      verify: `npm run verify -- ${key}`,
    },
    {
      id: "sources-hash",
      group: "commitment",
      label: "The committed sources hash matches the sources rebuilt from the on-chain rule",
      ok: rebuiltSourcesHash === sourcesHashOnChain,
      detail: `sources document v${version} hashes to ${rebuiltSourcesHash.slice(0, 16)}…; committed ${sourcesHashOnChain.slice(0, 16)}…`,
      verify: `npm run verify -- ${key}`,
    },
    {
      id: "no-hand-resolution",
      group: "authority",
      label: "No person can resolve the pm-AMM market by hand",
      ok: !!pm && pm.authority === AUTHORITY_PDA,
      detail: pm
        ? pm.authority === AUTHORITY_PDA
          ? `the pm-AMM authority is ${AUTHORITY_PDA}, the program's PDA, which only the program can sign for`
          : `the pm-AMM authority is ${pm.authority}, NOT the program's PDA`
        : "pm-AMM account missing",
      verify: `npm run attack -- override ${key}`,
    },
    {
      id: "same-end-time",
      group: "authority",
      label: "The pm-AMM market ends when the committed rule says",
      ok: !!pm && pm.endTs === endTs,
      detail: pm ? `pm-AMM end ${iso(pm.endTs)}; committed ${iso(endTs)}` : "pm-AMM account missing",
      verify: `npm run verify -- ${key}`,
    },
  ];

  let settled: ReceiptApiResponse["settled"] = null;
  let voided: ReceiptApiResponse["voided"] = null;
  if (outcome === 1 || outcome === 2) {
    const recomputed = evaluateRule(rule, { feedId, price: settlePrice, conf: settleConf, expo: settleExpo, publishTime: settlePublishTime });
    const expected = recomputed.ok ? (recomputed.yes ? 1 : 2) : 0;
    const match = recomputed.ok && outcome === expected && !!pm?.resolved && pm.winningSide === expected;
    const problems: string[] = [];
    if (!recomputed.ok) problems.push(`recorded settlement price is not valid evidence (${recomputed.reason})`);
    if (outcome !== expected) problems.push(`record says ${sideName(outcome)}, rule says ${sideName(expected)}`);
    if (!pm?.resolved) problems.push("pm-AMM market is not resolved");
    else if (pm.winningSide !== expected) problems.push(`pm-AMM paid ${sideName(pm.winningSide)}, rule says ${sideName(expected)}`);

    checks.push({
      id: "outcome-recomputed",
      group: "settlement",
      label: "The outcome recomputed from the committed rule matches the settlement",
      ok: match,
      detail: match
        ? `record ${sideName(outcome)}, pm-AMM ${sideName(pm!.winningSide)}, recomputed from the rule ${sideName(expected)}`
        : problems.join("; "),
      verify: `npm run market -- resolve ${key}`,
    });
    checks.push({
      id: "evidence-in-window",
      group: "settlement",
      label: "The settling Pyth update is inside the committed window, on the committed feed, within the confidence limit",
      ok: recomputed.ok,
      detail: recomputed.ok
        ? `price ${priceString(settlePrice, settleExpo)} (confidence ${priceString(settleConf, settleExpo)}) published ${iso(settlePublishTime)}, window ${iso(endTs)} to ${iso(windowEnd)}`
        : recomputed.reason,
      verify: `npm run market -- resolve ${key}`,
    });
    if (ev) {
      checks.push({
        id: "earliest-recorded",
        group: "settlement",
        label: "The settling update is the earliest that anyone submitted",
        ok: best > 0 && best === settlePublishTime,
        detail: `recorded candidate publish_time ${best}; settled on publish_time ${settlePublishTime}`,
        verify: `npm run market -- resolve ${key}`,
      });
    }
    settled = {
      outcome: outcome === 1 ? "YES" : "NO",
      price: priceString(settlePrice, settleExpo),
      publishTime: settlePublishTime,
      settler,
      settlerKind: settlerKind(settler),
    };
  } else if (outcome === 3) {
    const voidOk = !pm?.resolved && (!pm || pm.winningSide === 0) && best === 0;
    checks.push({
      id: "void-valid",
      group: "settlement",
      label: "Voided with no in-window evidence and pm-AMM stayed unresolved",
      ok: voidOk,
      detail: voidOk
        ? `record VOID at slot ${settleSlot}, pm-AMM unresolved (no YES/NO payout; LPs reclaim matched pairs)`
        : `pm-AMM resolved=${pm?.resolved}, winningSide=${pm?.winningSide}, bestPublishTime=${best}`,
      verify: `npm run market -- resolve ${key}`,
    });
    voided = { settler, settlerKind: settlerKind(settler), slot: settleSlot };
  }

  const whenUtc = formatTicketUtc(endTs);
  let yesPrice: number | null = null;
  let ticketYes: string | null = null;
  let ticketNo: string | null = null;
  const safeCost = Number.isFinite(costUsdc) && costUsdc > 0 ? costUsdc : 2;
  if (pm && outcome === 0 && !pm.resolved && now < pm.endTs && pm.lZero > 0n) {
    const remaining = Math.max(0, pm.endTs - now);
    const prevRef = pm.lastAccrualTs > 0 ? pm.lastAccrualTs : pm.startTs;
    const prevRemaining = Math.max(remaining, pm.endTs - prevRef);
    const ratio = prevRemaining > 0 ? Math.sqrt(remaining / prevRemaining) : 0;
    const lEff = i80f48ToNumber(pm.lZero) * Math.sqrt(remaining);
    const rx = i80f48ToNumber(pm.reserveYes) * ratio;
    const ry = i80f48ToNumber(pm.reserveNo) * ratio;
    if (lEff > 0) {
      const p = normCdf((ry - rx) / lEff);
      if (Number.isFinite(p)) yesPrice = Math.min(1, Math.max(0, p));
      const rawIn = Math.round(safeCost * 1e6) * 0.98;
      const outYes = estimateBuyOutput(rx, ry, lEff, rawIn, "yes") / 1e6;
      const outNo = estimateBuyOutput(rx, ry, lEff, rawIn, "no") / 1e6;
      if (outYes > 0) {
        ticketYes = `Costs ${safeCost.toFixed(2)} mUSDC. Pays ${outYes.toFixed(2)} mUSDC if ${feedName} is above $${strikeStr} at ${whenUtc}. The rule was sealed on-chain before anyone traded.`;
      }
      if (outNo > 0) {
        ticketNo = `Costs ${safeCost.toFixed(2)} mUSDC. Pays ${outNo.toFixed(2)} mUSDC if ${feedName} is at or below $${strikeStr} at ${whenUtc}. The rule was sealed on-chain before anyone traded.`;
      }
    }
  }
  const ticketSummary = ticketYes
    ?? (settled
      ? `Settled ${settled.outcome} on Pyth ${feedName} $${settled.price} at ${formatTicketUtc(settled.publishTime)} (strike $${strikeStr}). Winning shares pay 1.00 mUSDC.`
      : voided
        ? `Voided on-chain after no valid Pyth update landed in the window; LPs can reclaim matched YES+NO pairs as mUSDC.`
        : `Trading closed for ${feedName} > $${strikeStr} at ${whenUtc}. ${phaseText}`);

  const failing = checks.filter((c) => !c.ok).map((c) => c.id);
  return {
    schema: "resolution-receipt/v1",
    cluster: "devnet",
    programId: PROGRAM_ID,
    upgradeAuthority: acc.upgradeAuthority,
    recomputedAt: now,
    verified: failing.length === 0,
    market: key,
    name,
    question,
    flow,
    phase,
    phaseText,
    rule: {
      feedId,
      feedName,
      strike: strike.toString(),
      strikeExpo,
      endTs,
      windowSecs,
      maxConfBps,
    },
    settled,
    voided,
    ticket: {
      costUsdc: safeCost,
      yesPrice,
      yes: ticketYes,
      no: ticketNo,
      summary: ticketSummary,
    },
    checks,
    failing,
    urls: {
      market: `${ORIGIN}/market/${key}`,
      receipt: `${ORIGIN}/receipt/${key}`,
      api: `${ORIGIN}/api/receipt/${key}`,
    },
    trustNote:
      "Recomputed from public Solana devnet accounts by this endpoint; verify independently without trusting us via buildReceipt() or keyless `npm run verify` / `npm run market -- resolve`.",
  };
}

async function rpcCall<T>(rpc: string, method: string, params: unknown[]): Promise<T> {
  const res = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status}`);
  const body = (await res.json()) as { result?: T; error?: { message?: string } };
  if (body.error) throw new Error(body.error.message ?? JSON.stringify(body.error));
  return body.result as T;
}

async function fetchFromDevnet(market: string, rpc = DEFAULT_RPC): Promise<DecodedChainAccounts | null> {
  const [recList, evList, multiRes] = await Promise.all([
    rpcCall<Array<{ account: { data: [string, string] } }>>(rpc, "getProgramAccounts", [
      PROGRAM_ID,
      { encoding: "base64", filters: [{ dataSize: RECORD_SIZE }, { memcmp: { offset: 40, bytes: market } }] },
    ]),
    rpcCall<Array<{ account: { data: [string, string] } }>>(rpc, "getProgramAccounts", [
      PROGRAM_ID,
      { encoding: "base64", filters: [{ dataSize: EVIDENCE_SIZE }, { memcmp: { offset: 8, bytes: market } }] },
    ]),
    rpcCall<{ value: Array<{ owner: string; data: [string, string] } | null> }>(rpc, "getMultipleAccounts", [
      [market, PROGRAM_ID],
      { encoding: "base64", commitment: "confirmed" },
    ]),
  ]);

  const recB64 = recList[0]?.account?.data?.[0];
  if (!recB64) return null;
  const recordBuf = Buffer.from(recB64, "base64");
  const evB64 = evList[0]?.account?.data?.[0];
  const evidenceBuf = evB64 ? Buffer.from(evB64, "base64") : null;
  const pmAcc = multiRes.value?.[0];
  const pmBuf = pmAcc && pmAcc.owner === PM_AMM_ID ? Buffer.from(pmAcc.data[0], "base64") : null;

  let upgradeAuthority: string | null = null;
  const progAcc = multiRes.value?.[1];
  if (progAcc?.data?.[0]) {
    const progBuf = Buffer.from(progAcc.data[0], "base64");
    const progDataKey = toBase58(progBuf.subarray(4, 36));
    const pdRes = await rpcCall<{ value: { data: [string, string] } | null }>(rpc, "getAccountInfo", [
      progDataKey,
      { encoding: "base64", commitment: "confirmed" },
    ]);
    if (pdRes.value?.data?.[0]) {
      const pdBuf = Buffer.from(pdRes.value.data[0], "base64");
      upgradeAuthority = pdBuf[12] === 1 ? toBase58(pdBuf.subarray(13, 45)) : null;
    }
  }

  return { market, recordBuf, evidenceBuf, pmBuf, upgradeAuthority };
}

export interface ReceiptHandlerDeps {
  fetchAccounts: (market: string) => Promise<DecodedChainAccounts | null>;
  nowSecs?: () => number;
}

export function createReceiptHandler(deps?: ReceiptHandlerDeps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return async function handler(req: any, res: any) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    if (req.method && req.method !== "GET") {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.status(405).json({ error: "Method not allowed; use GET" });
      return;
    }

    const rawMarket =
      typeof req.query?.market === "string"
        ? req.query.market.trim()
        : typeof req.url === "string"
          ? req.url.split("?")[0].split("/").filter(Boolean).pop() ?? ""
          : "";

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (!PUBKEY_RE.test(rawMarket)) {
      res.status(400).json({ error: "Invalid Solana market address", market: rawMarket || null });
      return;
    }

    try {
      const acc = deps ? await deps.fetchAccounts(rawMarket) : await fetchFromDevnet(rawMarket);
      if (!acc) {
        res.status(404).json({ error: "Not a Resolution Trust market on Solana devnet", market: rawMarket });
        return;
      }
      const now = (deps?.nowSecs ?? (() => Math.floor(Date.now() / 1000)))();
      const rawAmt = typeof req.query?.amount === "string"
        ? Number(req.query.amount)
        : typeof req.url === "string" && req.url.includes("?")
          ? Number(new URLSearchParams(req.url.split("?")[1]).get("amount") ?? "2")
          : 2;
      const payload = recomputeReceiptFromBuffers(acc, now, Number.isFinite(rawAmt) && rawAmt > 0 ? rawAmt : 2);
      res.setHeader(
        "Cache-Control",
        payload.phase === "settled" || payload.phase === "voided"
          ? "public, s-maxage=60, stale-while-revalidate=300"
          : "public, s-maxage=10, stale-while-revalidate=30",
      );
      res.status(200).json(payload);
    } catch (e) {
      res.status(502).json({
        error: "Failed to read market from Solana devnet",
        detail: e instanceof Error ? e.message : String(e),
      });
    }
  };
}

export default createReceiptHandler();
