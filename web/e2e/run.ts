/**
 * npm run e2e   (builds nothing: run `npm run web:build` first)
 *
 * Drives the built app in a real headless Chromium against Solana devnet:
 *   - the home page's live counters and the bench number
 *   - the receipt of a settled market recomputes in the page, all checks pass
 *   - the receipt of a stuck market says so
 *   - the external-market check shows the wording panel, with the validation warning, and the Kalshi "not validated" banner
 *   - the full create flow: connect a wallet through the Wallet Standard, preview the rules, sign three transactions, land on the market page,
 *     compare the on-chain rules hash with the one previewed before signing, buy YES and see the price move
 *
 * HONEST LIMIT: the wallet is a MOCK that registers itself in the Wallet Standard as "Solflare" and signs with a throwaway key held by this script.
 * That exercises the app's Solflare code path (detect, connect, signTransaction), not the real Solflare extension, which this test cannot drive.
 *
 * Needs the network, and a funded builder wallet (~/.config/solana/id.json, or RT_WALLET) to fund the throwaway wallet; it is NOT part of `npm test`.
 * Writes docs/results/m4/e2e.txt.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { MUSDC_MINT, PM_AMM_FAUCET } from "../../src/constants";
import { recordPda } from "../../src/pdas";

const PORT = 4173, BASE = `http://127.0.0.1:${PORT}`;
const ROOT = path.resolve(__dirname, "../..");
const results: { name: string; ok: boolean; detail: string }[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (s: string) => console.log(s);

function findChromium(): string {
  const root = path.join(os.homedir(), "Library/Caches/ms-playwright");
  const found: string[] = [];
  const walk = (d: string, depth: number) => { if (depth > 5 || !fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, depth + 1); else if (/^(chrome-headless-shell|Chromium)$/.test(e.name)) found.push(p); } };
  walk(root, 0);
  if (!found.length) throw new Error("no Chromium found under ~/Library/Caches/ms-playwright (npx playwright-core install chromium)");
  return found[0];
}

async function step(name: string, fn: () => Promise<string>) {
  try { const detail = await fn(); results.push({ name, ok: true, detail }); log(`PASS  ${name}  ${detail}`); }
  catch (e) { const detail = String((e as Error).message ?? e).split("\n")[0].slice(0, 300); results.push({ name, ok: false, detail }); log(`FAIL  ${name}  ${detail}`); }
}

function loadBuilder(): Keypair | null {
  const p = process.env.RT_WALLET ?? path.join(os.homedir(), ".config/solana/id.json");
  return fs.existsSync(p) ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8")))) : null;
}

async function mockSolflare(page: Page, kp: Keypair) {
  await page.exposeFunction("__rtSign", (bytes: number[]) => {
    const tx = Transaction.from(Buffer.from(bytes));
    tx.partialSign(kp);
    return Array.from(tx.serialize({ requireAllSignatures: false, verifySignatures: false }));
  });
  // Plain JavaScript on purpose: a TypeScript function would be compiled with helpers (__name) that do not exist in the page.
  await page.addInitScript(`(() => {
    const account = { address: ${JSON.stringify(kp.publicKey.toBase58())}, publicKey: new Uint8Array(0), chains: ["solana:devnet"], features: ["solana:signTransaction"] };
    const wallet = {
      version: "1.0.0", name: "Solflare", icon: "data:image/svg+xml;base64,PHN2Zy8+", chains: ["solana:devnet"], accounts: [account],
      features: {
        "standard:connect": { version: "1.0.0", connect: async () => ({ accounts: [account] }) },
        "standard:disconnect": { version: "1.0.0", disconnect: async () => undefined },
        "standard:events": { version: "1.0.0", on: () => () => undefined },
        "solana:signTransaction": {
          version: "1.0.0", supportedTransactionVersions: ["legacy"],
          signTransaction: async (...inputs) => Promise.all(inputs.map(async (i) => ({ signedTransaction: new Uint8Array(await window.__rtSign(Array.from(i.transaction))) }))),
        },
      },
    };
    const register = ({ register }) => register(wallet);
    window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: register }));
    window.addEventListener("wallet-standard:app-ready", (e) => register(e.detail));
  })();`);
}

async function main() {
  const server = spawn("npx", ["vite", "preview", "--config", "web/vite.config.mts", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], { cwd: ROOT, stdio: "ignore" });
  const conn = new Connection("https://api.devnet.solana.com", "confirmed");
  let browser;
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) { try { up = (await fetch(BASE)).ok; } catch { /* not up yet */ } if (!up) await sleep(500); }
    if (!up) throw new Error(`the preview server did not start on ${BASE} (run npm run web:build first)`);
    browser = await chromium.launch({ executablePath: findChromium(), headless: true });

    // ---------- read-only pages (no wallet, no keys)
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await step("home: live counters come from the chain and the bench number is shown", async () => {
      await page.goto(BASE + "/");
      await page.waitForFunction(() => { const n = document.getElementById("stat-created"); return n && /^\d+$/.test(n.textContent ?? ""); }, null, { timeout: 60000 });
      const created = Number(await page.textContent("#stat-created")), mism = await page.textContent("#stat-mismatch");
      if (created < 12) throw new Error(`only ${created} markets counted`);
      await page.waitForFunction(() => /\d+ of \d+/.test(document.body.innerText), null, { timeout: 10000 });
      const bench = (await page.textContent("body"))!.match(/(\d+) of (\d+)\s*scripted/);
      return `${created} markets created, ${mism} mismatches, bench headline "${bench?.[1]} of ${bench?.[2]}"`;
    });

    await step("receipt of a market settled by the builder wallet: every check passes, recomputed in the page", async () => {
      await page.goto(BASE + "/receipt/ALbZFindpno8ozKbZqN9cnGAmsGgAJgynnEf2FNnGWUe");
      await page.waitForSelector("#receipt-verdict", { timeout: 60000 });
      const v = (await page.textContent("#receipt-verdict"))!;
      if (!/All \d+ checks pass/.test(v)) throw new Error("verdict: " + v.slice(0, 160));
      const out = await page.textContent("#receipt-outcome");
      return `${v.match(/All \d+ checks pass/)![0]}; outcome ${out}`;
    });

    await step("receipt of an unsettled timed-out market says it can be voided", async () => {
      await page.goto(BASE + "/receipt/9Nnv4H2oWEWRQPKtVhmXhddy4VHm1jTSJhC4oxBxV6jJ");
      await page.waitForSelector("#receipt-verdict", { timeout: 60000 });
      const t = (await page.textContent("body"))!;
      if (!/void_market|Voided on-chain/.test(t)) throw new Error("the voidable/voided state was not shown");
      return "voidable/voided state shown";
    });

    await step("attack bench page lists every attack and shows the ones that get through", async () => {
      await page.goto(BASE + "/bench");
      await page.waitForSelector("#bench-table", { timeout: 20000 });
      const rows = await page.locator("#bench-table tbody tr").count(), missed = await page.textContent("#bench-MISSED");
      if (rows < 30) throw new Error(`only ${rows} attacks listed`);
      return `${rows} attacks listed, ${missed} missed`;
    });

    await step("external market check: wording panel carries the validation warning; Kalshi is marked not validated", async () => {
      await page.goto(BASE + "/check?id=OAIAGI-29");
      await page.waitForSelector("#wording-panel", { timeout: 60000 });
      const t = (await page.textContent("#wording-panel"))!;
      if (!/has not been shown to predict disputes/.test(t) || !/AUC 0\.54/.test(t)) throw new Error("validation warning missing");
      if (!(await page.$("#kalshi-warning"))) throw new Error("no Kalshi not-validated banner");
      return "warning and Kalshi banner shown";
    });
    await step("no script errors on the read-only pages", async () => { if (errors.length) throw new Error(errors[0]); return "none"; });
    await ctx.close();

    // ---------- the create flow, signing through the Wallet Standard with a MOCK Solflare
    const builder = loadBuilder();
    const kp = Keypair.generate();
    let fundedOk = false;
    await step("fund a throwaway test wallet (SOL from the builder wallet, test USDC from the pm-AMM faucet)", async () => {
      if (!builder) throw new Error("no builder wallet to fund the test wallet");
      await sleep(4000); // avoid public devnet RPC 429 immediately after read-only getProgramAccounts calls
      let bh = "";
      for (let attempt = 0; attempt < 4; attempt++) {
        try { bh = (await conn.getLatestBlockhash()).blockhash; break; }
        catch (e) { if (attempt === 3) throw e; await sleep(4000 * (attempt + 1)); }
      }
      const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: builder.publicKey, toPubkey: kp.publicKey, lamports: 0.25 * LAMPORTS_PER_SOL }));
      tx.feePayer = builder.publicKey; tx.recentBlockhash = bh; tx.sign(builder);
      await conn.confirmTransaction(await conn.sendRawTransaction(tx.serialize()), "confirmed");
      const res = await fetch(PM_AMM_FAUCET, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: kp.publicKey.toBase58() }) });
      let via = "pm-AMM faucet";
      if (!res.ok) {
        const srcAta = getAssociatedTokenAddressSync(MUSDC_MINT, builder.publicKey);
        const dstAta = getAssociatedTokenAddressSync(MUSDC_MINT, kp.publicKey);
        const ttx = new Transaction().add(
          createAssociatedTokenAccountIdempotentInstruction(builder.publicKey, dstAta, kp.publicKey, MUSDC_MINT),
          createTransferInstruction(srcAta, dstAta, builder.publicKey, 20_000_000n),
        );
        ttx.feePayer = builder.publicKey;
        ttx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
        ttx.sign(builder);
        await conn.confirmTransaction(await conn.sendRawTransaction(ttx.serialize()), "confirmed");
        via = "builder mUSDC fallback (pm-AMM faucet capped)";
      }
      fundedOk = true;
      return `${kp.publicKey.toBase58().slice(0, 8)}… funded via ${via}`;
    });

    if (fundedOk) {
      const wctx = await browser.newContext();
      const wp = await wctx.newPage();
      await mockSolflare(wp, kp);
      let marketAddr = "", previewHash = "";
      await step("create: connect through the Wallet Standard, preview the rules and hashes before signing", async () => {
        await wp.goto(BASE + "/create");
        await wp.waitForSelector("#rules-hash", { timeout: 60000 });
        previewHash = (await wp.textContent("#rules-hash"))!;
        if (!/^[0-9a-f]{64}$/.test(previewHash)) throw new Error("no rules hash in the preview");
        await wp.click("#connect-solflare");
        await wp.waitForSelector("#bal-sol", { timeout: 30000 });
        return `connected as "Solflare" (mock); previewed rules hash ${previewHash.slice(0, 12)}…`;
      });
      await step("create: sign the three transactions and land on the shareable market page", async () => {
        await wp.click("summary"); // the liquidity field is inside the collapsed "settings you can leave alone"
        await wp.fill("#seed", "5");
        await wp.waitForTimeout(500);
        previewHash = (await wp.textContent("#rules-hash"))!; // the end time rounds to the minute, so re-read right before signing
        await wp.click("#create-btn");
        await wp.waitForURL(/\/market\//, { timeout: 180000 });
        marketAddr = new URL(wp.url()).pathname.split("/").pop()!;
        await wp.waitForSelector("#share-link", { timeout: 60000 });
        const link = await wp.inputValue("#share-link");
        if (!link.endsWith(`/market/${marketAddr}`)) throw new Error("share link is wrong: " + link);
        return `market ${marketAddr}`;
      });
      await step("create: the rules hash stored on-chain equals the one previewed before signing", async () => {
        const acct = await conn.getAccountInfo(recordPda(new PublicKey(marketAddr)), "confirmed");
        if (!acct) throw new Error("no record on-chain");
        // Record layout (after the 8-byte discriminator): creator 32, pm_market 32, market_id 8, rules_hash 32
        const onchain = Buffer.from(acct.data.subarray(8 + 32 + 32 + 8, 8 + 32 + 32 + 8 + 32)).toString("hex");
        if (onchain !== previewHash) throw new Error(`on-chain ${onchain.slice(0, 12)}… vs previewed ${previewHash.slice(0, 12)}…`);
        return `both ${onchain.slice(0, 16)}…`;
      });
      await step("trade: buy YES through the pm-AMM and see the price move", async () => {
        await wp.waitForSelector("#yes-price", { timeout: 60000 });
        const before = parseFloat((await wp.textContent("#yes-price"))!);
        await wp.fill("#trade-amount", "1");
        await wp.click("#buy-yes");
        await wp.waitForFunction(() => /Bought|Could not trade/.test(document.getElementById("trade-msg")?.textContent ?? ""), null, { timeout: 120000 });
        const msg = (await wp.textContent("#trade-msg"))!;
        if (!/Bought/.test(msg)) throw new Error(msg.slice(0, 200));
        await wp.waitForFunction((b) => { const t = document.getElementById("yes-price")?.textContent; return t && parseFloat(t) > b; }, before, { timeout: 30000 });
        return `YES ${before.toFixed(1)}% to ${parseFloat((await wp.textContent("#yes-price"))!).toFixed(1)}%`;
      });
      await step("the new market has a receipt that says it is waiting for its event", async () => {
        await wp.goto(BASE + `/receipt/${marketAddr}`);
        await wp.waitForSelector("#receipt-verdict", { timeout: 60000 });
        const v = (await wp.textContent("#receipt-verdict"))!;
        if (!/All \d+ checks pass/.test(v)) throw new Error(v.slice(0, 200));
        return `${v.match(/All \d+ checks pass/)![0]}; the keeper settles it after its event`;
      });
      fs.writeFileSync(path.join(ROOT, "docs/results/m4/e2e-created-market.txt"), marketAddr + "\n");
      await wctx.close();
    }
  } finally {
    await browser?.close().catch(() => undefined);
    server.kill();
  }
  const failed = results.filter((r) => !r.ok).length;
  const out = [`# Browser end-to-end run (real headless Chromium, Solana devnet, MOCK Solflare via the Wallet Standard)`, ...results.map((r) => `${r.ok ? "PASS" : "FAIL"}  ${r.name}\n      ${r.detail}`), "", `${results.length - failed} of ${results.length} steps passed`].join("\n");
  fs.mkdirSync(path.join(ROOT, "docs/results/m4"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "docs/results/m4/e2e.txt"), out + "\n");
  log("\n" + out.split("\n").slice(-1)[0]);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
