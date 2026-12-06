/**
 * npm run verify -- MARKET_ID [--anchorer PUBKEY]
 * Reads the on-chain score anchor, loads the input snapshot whose sha256 it
 * commits to, recomputes the score with the method version the anchor was made with
 * (v1 is frozen, so old anchors stay verifiable), and compares.
 * For markets created through Resolution Trust it also re-hashes the rules and
 * sources documents against the committed hashes.
 */
import { PublicKey } from "@solana/web3.js";
import { fetchEvidence, fetchRecord, fetchScoreAnchor, hasWallet, provider, scorePda } from "../chain";
import { PUBLISHED_ANCHORER, RT_PROGRAM_ID, explorerAccount, explorerTx } from "../config";
import { feedById } from "../constants";
import { rulesText, sourcesDoc, type PriceRuleParams } from "../rules";
import { canonicalJson, sha256Hex } from "../hash";
import { PRIORS_SHA256, SUBSCORE_KEYS, SUPPORTED_VERSIONS, anchorSubject, inputsHash, scoreWith, subscoreValues, subscoresFromChain } from "../scorer";
import { loadMarketDoc, loadSnapshot } from "../store";
import { parseArgs, run } from "./args";

run(async () => {
  const { pos, flags } = parseArgs();
  const id = pos[0];
  if (!id) throw new Error("usage: npm run verify -- MARKET_ID [--anchorer PUBKEY]");
  const p = provider();
  const isRt = id.length >= 32 && (() => { try { new PublicKey(id); return true; } catch { return false; } })();
  const baseSubject = isRt ? `rt:${id}` : `jup:${id}`;
  // Anchorer: --anchorer, else your wallet if it anchored this market, else the wallet that published this repo's anchors.
  // Method: --method N, else the latest method that has an anchor (v1 anchors live at the bare subject, v2+ at subject@vN).
  const versions = flags.method !== undefined && flags.method !== true ? [Number(flags.method)] : [...SUPPORTED_VERSIONS].sort((x, y) => y - x);
  const anchorers = flags.anchorer ? [new PublicKey(String(flags.anchorer))] : [...(hasWallet() ? [p.wallet.publicKey] : []), PUBLISHED_ANCHORER];
  let anchorer = anchorers[anchorers.length - 1];
  let subject = anchorSubject(baseSubject, versions[versions.length - 1]);
  find: for (const v of versions) for (const who of anchorers) {
    if (await fetchScoreAnchor(p, who, anchorSubject(baseSubject, v))) { anchorer = who; subject = anchorSubject(baseSubject, v); break find; }
  }
  let ok = true;
  const check = (label: string, pass: boolean, detail = "") => {
    ok &&= pass;
    console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? `  ${detail}` : ""}`);
  };

  const a = await fetchScoreAnchor(p, anchorer, subject);
  if (!a) {
    if (!isRt) throw new Error(`no score anchored for ${baseSubject} by ${anchorer.toBase58()}`);
    console.log(`note  no score anchored for ${baseSubject} (tried ${versions.map((v) => anchorSubject(baseSubject, v)).join(", ")}) by ${anchorer.toBase58()}; checking the committed rules only`);
  } else {
  const onchainHash = Buffer.from(a.inputsHash).toString("hex");
  console.log(`anchor     ${explorerAccount(scorePda(anchorer, subject))}  (key ${subject})`);
  const onchainSubs = subscoresFromChain(a.subscores);
  console.log(`on-chain   score ${a.score}, sub-scores [${onchainSubs.map((x) => (x === null ? "n/a" : x)).join(", ")}], method v${a.methodVersion}, inputs ${onchainHash}`);

  const snap = loadSnapshot(baseSubject, onchainHash);
  check("input snapshot for the anchored hash is published", !!snap, snap ? "" : `docs/results/scores/.../${onchainHash}.json missing`);
  if (snap) {
    check("snapshot inputs hash to the anchored value", inputsHash(snap.input) === onchainHash);
    const supported = (SUPPORTED_VERSIONS as readonly number[]).includes(a.methodVersion);
    check("anchored method version is a published method", supported, `v${a.methodVersion} (published: ${SUPPORTED_VERSIONS.map((v) => "v" + v).join(", ")})`);
    const tx = snap.anchor && snap.anchor.anchorer === anchorer.toBase58() ? snap.anchor.tx : null;
    if (tx) {
      // The anchor transaction must have succeeded and written this anchor account via this program.
      const t = await p.connection.getTransaction(tx, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
      const keys = t?.transaction.message.staticAccountKeys.map((k) => k.toBase58()) ?? [];
      check(
        "anchor transaction succeeded and wrote this anchor",
        !!t && t.meta?.err === null && keys.includes(scorePda(anchorer, subject).toBase58()) && keys.includes(RT_PROGRAM_ID.toBase58()),
        explorerTx(tx),
      );
    } else console.log("note  snapshot has no anchor tx for this anchorer (anchored from elsewhere); the account itself is the evidence");
    if (supported) {
      const r = scoreWith(a.methodVersion, snap.input);
      check(`recomputed score (method v${a.methodVersion}) equals on-chain score`, r.score === a.score, `${r.score} vs ${a.score}`);
      const subs = subscoreValues(r);
      check("recomputed sub-scores equal on-chain sub-scores", subs.every((s, i) => s === onchainSubs[i]), `[${subs.map((x) => (x === null ? "n/a" : x)).join(", ")}] over ${SUBSCORE_KEYS.length} sub-scores`);
      if (a.methodVersion === 2) check("priors file is the one method v2 is pinned to", (r as { priorsSha256?: string }).priorsSha256 === PRIORS_SHA256, PRIORS_SHA256.slice(0, 16) + "…");
    }
  }
  }

  if (isRt) {
    const rec = await fetchRecord(p, new PublicKey(id));
    if (!rec) throw new Error("record not found");
    let doc: ReturnType<typeof loadMarketDoc> | null = null;
    try { doc = loadMarketDoc(id); } catch { /* browser-created market has no local file; verify purely from chain */ }
    if (doc) {
      check("rules document hashes to the committed rules hash", sha256Hex(doc.rulesText) === Buffer.from(rec.rulesHash).toString("hex"));
      check("sources document hashes to the committed sources hash", sha256Hex(canonicalJson(doc.sources)) === Buffer.from(rec.sourcesHash).toString("hex"));
    } else {
      console.log(`note  no local docs/markets/${id}.json (market created in browser or elsewhere); verifying purely from on-chain parameters`);
    }
    // The committed hashes must describe the rule the program actually enforces:
    // rebuild both documents from the on-chain parameters alone and re-hash.
    const feedId = Buffer.from(rec.feedId).toString("hex");
    const feedName = feedById(feedId)?.name;
    // Markets created from M2 on have an evidence account and rules text v2; older ones keep the frozen v1 text.
    const version = (await fetchEvidence(p, new PublicKey(id))) ? 2 : 1;
    console.log(`rules      version ${version} (${version === 2 ? "earliest in-window update wins" : "legacy: first valid in-window update submitted wins"})`);
    if (!feedName) check("committed feed is a known feed", false, feedId);
    else {
      const onchain: PriceRuleParams = {
        feedId,
        feedName,
        strike: BigInt(rec.strike.toString()),
        strikeExpo: rec.strikeExpo,
        endTs: Number(rec.endTs.toString()),
        windowSecs: rec.windowSecs,
        maxConfBps: rec.maxConfBps,
      };
      check("rules text rebuilt from the enforced on-chain rule matches the committed hash", sha256Hex(rulesText(onchain, version)) === Buffer.from(rec.rulesHash).toString("hex"));
      check("sources rebuilt from the enforced on-chain rule match the committed hash", sha256Hex(canonicalJson(sourcesDoc(onchain, version))) === Buffer.from(rec.sourcesHash).toString("hex"));
      check("rules were committed before the event", Number(rec.committedTs.toString()) < onchain.endTs, `${onchain.endTs - Number(rec.committedTs.toString())}s before`);
    }
  }
  console.log(ok ? "VERIFIED" : "MISMATCH");
  if (!ok) process.exitCode = 1;
});
