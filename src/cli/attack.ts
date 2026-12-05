/**
 * Adversarial pass. Every on-chain attack is sent for real with preflight
 * disabled, so a refusal lands on devnet as a failed transaction that anyone
 * can inspect.
 *
 * npm run attack -- recommit      MARKET   re-run create_market on a committed market with different rules
 * npm run attack -- update-rules  MARKET   call an "update_rules" instruction (none exists)
 * npm run attack -- tamper-doc    MARKET   edit the published rules text after commitment, then check hashes
 * npm run attack -- override      MARKET   creator calls pm-AMM resolve_market directly with the opposite outcome
 * npm run attack -- early         MARKET   submit evidence (or resolve, on a legacy market) before the event
 * npm run attack -- wrong-feed    MARKET   submit a real, fully verified Pyth BTC/USD account
 * npm run attack -- fake-oracle   MARKET   submit an account that is not a Pyth price update
 * npm run attack -- legacy-on-new MARKET   settle an evidence-flow market with the legacy `resolve` (first submitted wins)
 * npm run attack -- finalize-early MARKET  finalize before the window and the finalize delay have passed
 * npm run attack -- late-pick     MARKET   submit a LATER in-window update after an earlier one was recorded
 * npm run attack -- resubmit      MARKET   submit the very same update twice
 * npm run attack -- double        MARKET   settle an already resolved market again
 * npm run attack -- legacy-stuck  MARKET   legacy resolve on a market whose window passed unsettled
 * npm run attack -- suppress      MARKET   nobody submits the earliest update; submit only the SECOND in-window one (the residual exposure)
 */
import { createHash } from "node:crypto";
import {
  ComputeBudgetProgram,
  Keypair,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { BN } from "@anchor-lang/core";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { METAPLEX_PROGRAM_ID, deriveMarketVault, deriveMetadataPda, deriveNoMint, deriveYesMint } from "@pm-amm/sdk";
import type { AnchorProvider } from "@anchor-lang/core";
import { authorityPda, evidencePda, fetchEvidence, fetchRecord, finalizeMarket, hasWallet, pmMarketState, provider, recordPda, rtProgram, submitEvidence } from "../chain";
import { MUSDC_MINT, PM_AMM_ID, RT_PROGRAM_ID, SOL_USD_PUSH, WALLET_PATH, explorerTx } from "../config";
import { sha256Hex } from "../hash";
import { loadMarketDoc } from "../store";
import { parseArgs, run } from "./args";

/** Real devnet Pyth push account for BTC/USD (shard 0), owned by the Pyth receiver and fully verified. */
const BTC_USD_PUSH = new PublicKey("4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo");

async function sendExpectingFailure(p: AnchorProvider, label: string, ixs: TransactionInstruction[], expect: RegExp) {
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ...ixs);
  tx.feePayer = p.wallet.publicKey;
  tx.recentBlockhash = (await p.connection.getLatestBlockhash("confirmed")).blockhash;
  const signed = await p.wallet.signTransaction(tx);
  const sig = await p.connection.sendRawTransaction(signed.serialize(), { skipPreflight: true });
  await p.connection.confirmTransaction(sig, "confirmed").catch(() => undefined);
  let t = null;
  for (let i = 0; i < 10 && !t; i++) {
    t = await p.connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (!t) await new Promise((r) => setTimeout(r, 1500));
  }
  const logs = t?.meta?.logMessages ?? [];
  const failed = !!t?.meta?.err;
  const reason = logs.find((l) => /Error Code|Error Message|custom program error|failed:|already in use|Unauthorized/.test(l)) ?? JSON.stringify(t?.meta?.err);
  const refused = failed && expect.test(logs.join("\n") + JSON.stringify(t?.meta?.err));
  console.log(`attack     ${label}`);
  console.log(`result     ${failed ? "REFUSED on-chain" : "SUCCEEDED (attack worked!)"}`);
  console.log(`reason     ${reason}`);
  console.log(`expected   ${expect}  -> ${refused ? "as expected" : "UNEXPECTED"}`);
  console.log(`tx         ${explorerTx(sig)}`);
  if (!refused) process.exitCode = 1;
}

const anchorDisc = (name: string) => createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);

async function resolveIx(p: AnchorProvider, pmMarket: PublicKey, priceUpdate: PublicKey) {
  return rtProgram(p)
    .methods.resolve()
    .accountsStrict({ settler: p.wallet.publicKey, record: recordPda(pmMarket), pmMarket, authority: authorityPda(), priceUpdate, evidence: evidencePda(pmMarket), pmAmmProgram: PM_AMM_ID })
    .instruction();
}

async function submitIx(p: AnchorProvider, pmMarket: PublicKey, priceUpdate: PublicKey) {
  return rtProgram(p)
    .methods.submitEvidence()
    .accountsStrict({ settler: p.wallet.publicKey, record: recordPda(pmMarket), evidence: evidencePda(pmMarket), priceUpdate })
    .instruction();
}

async function finalizeIx(p: AnchorProvider, pmMarket: PublicKey) {
  return rtProgram(p)
    .methods.finalize()
    .accountsStrict({ settler: p.wallet.publicKey, record: recordPda(pmMarket), evidence: evidencePda(pmMarket), pmMarket, authority: authorityPda(), pmAmmProgram: PM_AMM_ID })
    .instruction();
}

/** The settlement instruction a market's flow uses: submit_evidence for evidence markets, resolve for legacy ones. */
async function settleIx(p: AnchorProvider, pmMarket: PublicKey, priceUpdate: PublicKey) {
  return (await fetchEvidence(p, pmMarket)) ? submitIx(p, pmMarket, priceUpdate) : resolveIx(p, pmMarket, priceUpdate);
}

run(async () => {
  const { pos } = parseArgs();
  const [name, id] = pos;
  if (!name || !id) throw new Error("usage: npm run attack -- <recommit|update-rules|tamper-doc|override|early|wrong-feed|fake-oracle|legacy-on-new|finalize-early|late-pick|resubmit|double|legacy-stuck> MARKET");
  if (name !== "tamper-doc" && !hasWallet()) throw new Error(`on-chain attacks need a funded devnet wallet at ${WALLET_PATH}`);
  const p = provider();
  const pmMarket = new PublicKey(id);
  const rec = await fetchRecord(p, pmMarket);
  if (!rec) throw new Error(`no Resolution Trust record for ${id}`);
  console.log(`market     ${id}  (committed rules hash ${Buffer.from(rec.rulesHash).toString("hex").slice(0, 16)}…)`);

  switch (name) {
    case "recommit": {
      const yesMint = deriveYesMint(PM_AMM_ID, pmMarket);
      const noMint = deriveNoMint(PM_AMM_ID, pmMarket);
      const forged = createHash("sha256").update("Resolves YES no matter what.").digest();
      const ix = await rtProgram(p)
        .methods.createMarket(
          new BN(rec.marketId.toString()), new BN(Math.floor(Date.now() / 1000) + 3600), "forged", 5000,
          [...forged], [...forged], rec.feedId, new BN(1), -2, 120, 100,
        )
        .accountsStrict({
          creator: p.wallet.publicKey, record: recordPda(pmMarket), evidence: evidencePda(pmMarket), authority: authorityPda(), pmMarket,
          collateralMint: MUSDC_MINT, yesMint, noMint, vault: deriveMarketVault(PM_AMM_ID, pmMarket),
          yesMetadata: deriveMetadataPda(yesMint, METAPLEX_PROGRAM_ID), noMetadata: deriveMetadataPda(noMint, METAPLEX_PROGRAM_ID),
          tokenMetadataProgram: METAPLEX_PROGRAM_ID, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
          rent: SYSVAR_RENT_PUBKEY, pmAmmProgram: PM_AMM_ID,
        })
        .instruction();
      return sendExpectingFailure(p, "re-commit different rules (strike 0.01, forged hashes) for an existing market", [ix], /already in use/);
    }
    case "update-rules": {
      const ix = new TransactionInstruction({
        programId: RT_PROGRAM_ID,
        keys: [
          { pubkey: p.wallet.publicKey, isSigner: true, isWritable: true },
          { pubkey: recordPda(pmMarket), isSigner: false, isWritable: true },
        ],
        data: Buffer.concat([anchorDisc("update_rules"), Buffer.alloc(32, 7)]),
      });
      return sendExpectingFailure(p, "call update_rules(new_hash) on the record", [ix], /InstructionFallbackNotFound|Fallback functions are not supported|0x65/);
    }
    case "tamper-doc": {
      const doc = loadMarketDoc(id);
      const committed = Buffer.from(rec.rulesHash).toString("hex");
      const tampered = doc.rulesText.replace(/strictly greater than \d+/, "strictly greater than 1");
      console.log(`attack     publish an edited rules text after commitment (strike changed in the text only)`);
      console.log(`original   sha256 ${sha256Hex(doc.rulesText)}  ${sha256Hex(doc.rulesText) === committed ? "= committed" : "!= committed"}`);
      console.log(`tampered   sha256 ${sha256Hex(tampered)}  ${sha256Hex(tampered) === committed ? "= committed (attack worked!)" : "!= committed -> DETECTED by npm run verify"}`);
      if (sha256Hex(tampered) === committed || tampered === doc.rulesText) process.exitCode = 1;
      return;
    }
    case "override": {
      const st = await pmMarketState(p, pmMarket);
      const wrong = rec.outcome === 1 ? 1 : 0; // Side enum: Yes = 0, No = 1; pick the side the rule did NOT choose, or YES if unresolved
      const ix = new TransactionInstruction({
        programId: PM_AMM_ID,
        keys: [
          { pubkey: p.wallet.publicKey, isSigner: true, isWritable: false },
          { pubkey: pmMarket, isSigner: false, isWritable: true },
        ],
        data: Buffer.concat([Buffer.from([155, 23, 80, 173, 46, 74, 23, 239]), Buffer.from([wrong])]),
      });
      console.log(`context    market creator ${rec.creator.toBase58()} signs; pm-AMM authority is ${st.authority.toBase58()}`);
      return sendExpectingFailure(p, `market creator resolves pm-AMM directly as ${wrong === 0 ? "YES" : "NO"}`, [ix], /Unauthorized|ConstraintHasOne|ConstraintRaw|2001|2003|0x17/);
    }
    case "early": {
      return sendExpectingFailure(p, "settle before the event using the current (pre-event) Pyth price", [await settleIx(p, pmMarket, SOL_USD_PUSH)], /BeforeWindow/);
    }
    case "wrong-feed": {
      return sendExpectingFailure(p, "submit a genuine, fully verified Pyth update for BTC/USD", [await settleIx(p, pmMarket, BTC_USD_PUSH)], /WrongFeed/);
    }
    case "fake-oracle": {
      // An account we control, filled with nothing a Pyth update would contain.
      const fake = Keypair.generate();
      const space = 134;
      const lamports = await p.connection.getMinimumBalanceForRentExemption(space);
      const create = SystemProgram.createAccount({ fromPubkey: p.wallet.publicKey, newAccountPubkey: fake.publicKey, lamports, space, programId: SystemProgram.programId });
      await p.sendAndConfirm(new Transaction().add(create), [fake]);
      return sendExpectingFailure(p, `submit a non-Pyth account (${fake.publicKey.toBase58()})`, [await settleIx(p, pmMarket, fake.publicKey)], /NotPythAccount/);
    }
    case "legacy-on-new": {
      return sendExpectingFailure(p, "settle an evidence-flow market with the legacy resolve (first valid update submitted wins)", [await resolveIx(p, pmMarket, SOL_USD_PUSH)], /UseEvidenceFlow|AlreadyResolved/);
    }
    case "finalize-early": {
      return sendExpectingFailure(p, "finalize before the window and the finalize delay have passed", [await finalizeIx(p, pmMarket)], /NoEvidence|TooEarlyToFinalize/);
    }
    case "late-pick":
    case "resubmit": {
      const ev = await fetchEvidence(p, pmMarket);
      const px = (await import("../pyth")).readPythAccount;
      const cur = await px(p.connection, SOL_USD_PUSH);
      const best = ev ? ev.bestPublishTime.toNumber() : 0;
      console.log(`context    recorded candidate publish_time ${best || "none"}; the push account now holds publish_time ${cur.publishTime} (${cur.publishTime - best >= 0 ? "+" : ""}${cur.publishTime - best}s vs recorded)`);
      return sendExpectingFailure(
        p,
        name === "late-pick" ? "submit a LATER in-window update after an earlier candidate was recorded (settler picks a price)" : "submit the same update that is already recorded",
        [await submitIx(p, pmMarket, SOL_USD_PUSH)],
        /NotEarlier/,
      );
    }
    case "double": {
      const ix = (await fetchEvidence(p, pmMarket)) ? await finalizeIx(p, pmMarket) : await resolveIx(p, pmMarket, SOL_USD_PUSH);
      return sendExpectingFailure(p, "settle an already resolved market a second time", [ix], /AlreadyResolved/);
    }
    case "suppress": {
      // The attacker never submits the first in-window update (and no honest watcher does either), then submits the
      // second one. The program cannot know an earlier update existed: it only sees what is submitted.
      const { readPythAccount, formatPrice } = await import("../pyth");
      const { FINALIZE_DELAY_SECS } = await import("../rules");
      const endTs = Number(rec.endTs.toString()), windowEnd = endTs + rec.windowSecs;
      const seen: { t: number; price: string }[] = [];
      let submitted = false;
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const now = () => Math.floor(Date.now() / 1000);
      console.log(`attack     suppress the earliest in-window update, submit only the second (no honest watcher running)`);
      while (now() <= windowEnd) {
        const px = await readPythAccount(p.connection, SOL_USD_PUSH);
        if (!seen.length || seen[seen.length - 1].t !== px.publishTime) {
          seen.push({ t: px.publishTime, price: formatPrice(px.price, px.expo) });
          const inWin = px.publishTime >= endTs && px.publishTime <= windowEnd;
          const idx = seen.filter((x) => x.t >= endTs && x.t <= windowEnd).length;
          console.log(`seen       publish_time ${px.publishTime} (${new Date(px.publishTime * 1000).toISOString()}) price ${formatPrice(px.price, px.expo)} ${inWin ? `in window, #${idx}` : "outside window"}`);
          if (inWin && idx === 2 && !submitted) {
            const sig = await submitEvidence(p, pmMarket);
            submitted = true;
            console.log(`submitted  the SECOND in-window update: ${explorerTx(sig)}`);
          }
        }
        await sleep(2000);
      }
      const finalizeAt = windowEnd + FINALIZE_DELAY_SECS;
      while (now() < finalizeAt + 2) await sleep(1000);
      const sig = await finalizeMarket(p, pmMarket);
      const after = (await fetchRecord(p, pmMarket))!;
      const first = seen.find((x) => x.t >= endTs && x.t <= windowEnd);
      console.log(`finalized  ${explorerTx(sig)}`);
      console.log(`result     settled with publish_time ${after.settlePublishTime.toString()} price ${formatPrice(BigInt(after.settlePrice.toString()), after.settleExpo)}; the earliest in-window update was publish_time ${first?.t} price ${first?.price}`);
      const wasLater = first !== undefined && Number(after.settlePublishTime.toString()) > first.t;
      console.log(wasLater ? "EXPOSED    a later in-window update settled the market because nobody submitted the earliest one" : "NOT EXPOSED the earliest update settled");
      return;
    }
    case "legacy-stuck": {
      return sendExpectingFailure(p, "legacy resolve on a market whose window passed with nobody settling (evidence check passes, the rule then refuses)", [await resolveIx(p, pmMarket, SOL_USD_PUSH)], /AfterWindow/);
    }
    default:
      throw new Error(`unknown attack ${name}`);
  }
});
