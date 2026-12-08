import assert from "node:assert/strict";
import test from "node:test";
import { Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { MUSDC_MINT, RT_PROGRAM_ID } from "../src/constants";
import {
  APP_ORIGIN,
  ATA_RENT_LAMPORTS,
  DEFAULT_DAILY_CAP,
  DEVNET_GENESIS_HASH,
  GRANT_MUSDC_BASE,
  GRANT_SOL_LAMPORTS,
  MemoryFaucetKv,
  MIN_FAUCET_SOL_LAMPORTS,
  MUSDC_MINT_STR,
  PER_IP_DAILY_LIMIT,
  RESERVE_FLOOR_LAMPORTS,
  TX_FEE_BUFFER_LAMPORTS,
  buildCreateAtaIdempotentRawIx,
  buildSignedLegacyTx,
  buildSplTransferRawIx,
  buildSystemTransferRawIx,
  deriveAssociatedTokenAddress,
  extractTrustedClientIp,
  handleFaucetRequest,
  isOnEd25519Curve,
  type FaucetChainClient,
  type FaucetConfig,
} from "../src/faucet";

const SECRET_SALT = "test-secret-ip-salt-0123456789abcdef";
const SECRET_ADMIN = "test-secret-admin-token-0123456789abcdef";
const FAUCET_PUBKEY = Keypair.generate().publicKey.toBase58();

function makeMockChain(overrides: Partial<FaucetChainClient> = {}) {
  let sendCount = 0;
  const calls: { recipient: string; sendSolLamports: number; sendMusdcBase: bigint; createAta: boolean }[] = [];
  const client: FaucetChainClient = {
    faucetPubkey: FAUCET_PUBKEY,
    async getGenesisHash() {
      return DEVNET_GENESIS_HASH;
    },
    async getFaucetBalances() {
      return { solLamports: 5_000_000_000, musdcBase: 1_000_000_000n };
    },
    async getRecipientBalances() {
      return { solLamports: 0, musdcBase: 0n, hasMusdcAta: false };
    },
    async sendGrant(params) {
      sendCount += 1;
      calls.push(params);
      return { signature: `mockSig${sendCount}` };
    },
    ...overrides,
  };
  return { client, calls, getSendCount: () => sendCount };
}

function makeConfig(nowMs: () => number, overrides: Partial<FaucetConfig> = {}): FaucetConfig {
  return {
    envEnabled: true,
    vercelEnv: "production",
    allowedOrigin: APP_ORIGIN,
    ipSalt: SECRET_SALT,
    adminToken: SECRET_ADMIN,
    nowMs,
    ...overrides,
  };
}

function trustedHeaders(ip = "203.0.113.9", extra: Record<string, string> = {}) {
  return {
    origin: APP_ORIGIN,
    "x-vercel-forwarded-for": ip,
    ...extra,
  };
}

test("faucet rejects malformed, off-curve PDA, program ID, and self addresses with 400 and zero tx", async () => {
  const kv = new MemoryFaucetKv();
  const { client, getSendCount } = makeMockChain();
  const [pda] = PublicKey.findProgramAddressSync([Buffer.from("authority")], RT_PROGRAM_ID);

  const badInputs: unknown[] = [
    "",
    "not-a-pubkey",
    pda.toBase58(),
    RT_PROGRAM_ID.toBase58(),
    MUSDC_MINT.toBase58(),
    FAUCET_PUBKEY,
    12345,
  ];
  for (const wallet of badInputs) {
    const res = await handleFaucetRequest(
      { method: "POST", headers: trustedHeaders(), body: { wallet } },
      { config: makeConfig(() => Date.UTC(2026, 11, 8, 12, 0, 0)), kv, chain: client },
    );
    assert.equal(res.status, 400, `expected 400 for ${String(wallet)}`);
  }
  assert.equal(getSendCount(), 0);
  assert.equal(kv.keys().length, 0);
});

test("faucet IP extraction ignores spoofed x-forwarded-for and rejects requests without trusted Vercel headers", async () => {
  assert.equal(extractTrustedClientIp({ "x-forwarded-for": "1.2.3.4" }), null);
  assert.equal(
    extractTrustedClientIp({ "x-forwarded-for": "1.2.3.4", "x-vercel-forwarded-for": "198.51.100.42" }),
    "198.51.100.42",
  );
  assert.equal(
    extractTrustedClientIp({ "x-forwarded-for": "1.2.3.4", "x-real-ip": "198.51.100.77" }),
    "198.51.100.77",
  );

  const kv = new MemoryFaucetKv();
  const { client, getSendCount } = makeMockChain();
  const now = () => Date.UTC(2026, 11, 8, 12, 0, 0);

  // Request with ONLY x-forwarded-for must be rejected (400)
  const noTrusted = await handleFaucetRequest(
    {
      method: "POST",
      headers: { origin: APP_ORIGIN, "x-forwarded-for": "1.2.3.4" },
      body: { wallet: Keypair.generate().publicKey.toBase58() },
    },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(noTrusted.status, 400);

  // Rotating fake x-forwarded-for while x-vercel-forwarded-for stays constant hits the 10/day IP cap on #11
  const realIp = "203.0.113.55";
  for (let i = 0; i < PER_IP_DAILY_LIMIT; i++) {
    const res = await handleFaucetRequest(
      {
        method: "POST",
        headers: trustedHeaders(realIp, { "x-forwarded-for": `10.0.0.${i + 1}` }),
        body: { wallet: Keypair.generate().publicKey.toBase58() },
      },
      { config: makeConfig(now), kv, chain: client },
    );
    assert.equal(res.status, 200, `claim ${i + 1} should pass`);
  }

  const spoofed11 = await handleFaucetRequest(
    {
      method: "POST",
      headers: trustedHeaders(realIp, { "x-forwarded-for": "8.8.8.8" }),
      body: { wallet: Keypair.generate().publicKey.toBase58() },
    },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(spoofed11.status, 429);
  assert.equal(getSendCount(), PER_IP_DAILY_LIMIT);

  // Raw IP must never be stored in KV keys
  assert.ok(kv.keys().every((k) => !k.includes(realIp)), "raw client IP leaked into KV key");

  // A different trusted IP still succeeds
  const otherIp = await handleFaucetRequest(
    {
      method: "POST",
      headers: trustedHeaders("198.51.100.99"),
      body: { wallet: Keypair.generate().publicKey.toBase58() },
    },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(otherIp.status, 200);
});

test("CORS: GET status is public (*), POST allows only app origin and rejects cross-origin POST with 403", async () => {
  const kv = new MemoryFaucetKv();
  const { client, getSendCount } = makeMockChain();
  const now = () => Date.UTC(2026, 11, 8, 12, 0, 0);

  const getRes = await handleFaucetRequest(
    { method: "GET", headers: { origin: "https://any-site.example" } },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers["Access-Control-Allow-Origin"], "*");
  assert.equal((getRes.body.dailyCap as { limit: number }).limit, DEFAULT_DAILY_CAP);

  const evilPost = await handleFaucetRequest(
    {
      method: "POST",
      headers: { origin: "https://evil.example", "x-vercel-forwarded-for": "203.0.113.9" },
      body: { wallet: Keypair.generate().publicKey.toBase58() },
    },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(evilPost.status, 403);
  assert.equal(evilPost.headers["Access-Control-Allow-Origin"], undefined);
  assert.equal(getSendCount(), 0);

  const appPost = await handleFaucetRequest(
    {
      method: "POST",
      headers: trustedHeaders("203.0.113.9"),
      body: { wallet: Keypair.generate().publicKey.toBase58() },
    },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(appPost.status, 200);
  assert.equal(appPost.headers["Access-Control-Allow-Origin"], APP_ORIGIN);
});

test("per-wallet 24h limit holds under concurrent burst and resets after 24h", async () => {
  let clock = Date.UTC(2026, 11, 8, 12, 0, 0);
  const now = () => clock;
  const kv = new MemoryFaucetKv(now);
  const { client, getSendCount } = makeMockChain();
  const wallet = Keypair.generate().publicKey.toBase58();

  const burst = await Promise.all(
    Array.from({ length: 5 }, (_, idx) =>
      handleFaucetRequest(
        { method: "POST", headers: trustedHeaders(`203.0.113.${idx + 1}`), body: { wallet } },
        { config: makeConfig(now), kv, chain: client },
      ),
    ),
  );
  assert.equal(burst.filter((r) => r.status === 200).length, 1);
  assert.equal(burst.filter((r) => r.status === 429).length, 4);
  assert.equal(getSendCount(), 1);

  // Advance clock 24h + 1s -> wallet can claim again
  clock += 86_401_000;
  const retry = await handleFaucetRequest(
    { method: "POST", headers: trustedHeaders("203.0.113.99"), body: { wallet } },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(retry.status, 200);
  assert.equal(getSendCount(), 2);
});

test("admin kill switch and KV daily cap work without redeploy, reject body tokens, and rate-limit auth failures", async () => {
  const now = () => Date.UTC(2026, 11, 8, 12, 0, 0);
  const kv = new MemoryFaucetKv(now);
  const { client, getSendCount } = makeMockChain();

  // Body token must be rejected
  const bodyToken = await handleFaucetRequest(
    {
      method: "POST",
      headers: { "x-vercel-forwarded-for": "198.51.100.10" },
      body: { action: "disable", token: SECRET_ADMIN },
    },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(bodyToken.status, 400);

  // 5 failed auth attempts from one IP lock out that IP with 429 even if a later attempt has the right token
  const attackerIp = "198.51.100.11";
  for (let i = 0; i < 4; i++) {
    const bad = await handleFaucetRequest(
      {
        method: "POST",
        headers: { "x-vercel-forwarded-for": attackerIp, authorization: "Bearer wrong-token" },
        body: { action: "disable" },
      },
      { config: makeConfig(now), kv, chain: client },
    );
    assert.equal(bad.status, 401);
  }
  const fifth = await handleFaucetRequest(
    {
      method: "POST",
      headers: { "x-vercel-forwarded-for": attackerIp, authorization: "Bearer wrong-token" },
      body: { action: "disable" },
    },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(fifth.status, 429);
  const lockedEvenIfValid = await handleFaucetRequest(
    {
      method: "POST",
      headers: { "x-vercel-forwarded-for": attackerIp, authorization: `Bearer ${SECRET_ADMIN}` },
      body: { action: "disable" },
    },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(lockedEvenIfValid.status, 429);

  // Valid admin header from clean IP disables faucet immediately without redeploy
  const adminIp = "198.51.100.12";
  const disableRes = await handleFaucetRequest(
    {
      method: "POST",
      headers: { "x-vercel-forwarded-for": adminIp, authorization: `Bearer ${SECRET_ADMIN}` },
      body: { action: "disable" },
    },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(disableRes.status, 200);

  const statusDisabled = await handleFaucetRequest(
    { method: "GET", headers: {} },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(statusDisabled.body.status, "disabled");
  assert.equal((statusDisabled.body.killSwitch as { kvDisabled: boolean }).kvDisabled, true);

  const blockedClaim = await handleFaucetRequest(
    { method: "POST", headers: trustedHeaders("203.0.113.5"), body: { wallet: Keypair.generate().publicKey.toBase58() } },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(blockedClaim.status, 503);
  assert.equal(getSendCount(), 0);

  // Re-enable and lower daily cap via KV to 2 without redeploy
  const enableRes = await handleFaucetRequest(
    {
      method: "POST",
      headers: { "x-vercel-forwarded-for": adminIp, authorization: `Bearer ${SECRET_ADMIN}` },
      body: { action: "enable" },
    },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(enableRes.status, 200);

  const capRes = await handleFaucetRequest(
    {
      method: "POST",
      headers: { "x-vercel-forwarded-for": adminIp, authorization: `Bearer ${SECRET_ADMIN}` },
      body: { action: "set_cap", dailyCap: 2 },
    },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(capRes.status, 200);

  for (let i = 0; i < 2; i++) {
    const ok = await handleFaucetRequest(
      { method: "POST", headers: trustedHeaders(`203.0.113.${20 + i}`), body: { wallet: Keypair.generate().publicKey.toBase58() } },
      { config: makeConfig(now), kv, chain: client },
    );
    assert.equal(ok.status, 200);
  }
  const thirdCapped = await handleFaucetRequest(
    { method: "POST", headers: trustedHeaders("203.0.113.29"), body: { wallet: Keypair.generate().publicKey.toBase58() } },
    { config: makeConfig(now), kv, chain: client },
  );
  assert.equal(thirdCapped.status, 429);
  assert.equal(thirdCapped.body.status, "capped");
  assert.ok(thirdCapped.body.fallbacks);
});

test("devnet-only genesis guard, forbidden builder/keeper signer guard, and preview-disabled policy", async () => {
  const now = () => Date.UTC(2026, 11, 8, 12, 0, 0);
  const kv = new MemoryFaucetKv(now);
  const wallet = Keypair.generate().publicKey.toBase58();

  // Mainnet genesis hash must be refused
  const mainnet = makeMockChain({
    async getGenesisHash() {
      return "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
    },
  });
  const mainnetRes = await handleFaucetRequest(
    { method: "POST", headers: trustedHeaders(), body: { wallet } },
    { config: makeConfig(now), kv, chain: mainnet.client },
  );
  assert.equal(mainnetRes.status, 500);
  assert.equal(mainnet.getSendCount(), 0);

  // Builder / keeper pubkey must be refused as faucet signer
  const keeperSigner = makeMockChain({ faucetPubkey: "HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6" });
  const keeperRes = await handleFaucetRequest(
    { method: "POST", headers: trustedHeaders(), body: { wallet } },
    { config: makeConfig(now), kv, chain: keeperSigner.client },
  );
  assert.equal(keeperRes.status, 500);
  assert.equal(keeperSigner.getSendCount(), 0);

  // Preview deployment stays disabled unless allowPreview=true
  const { client } = makeMockChain();
  const previewGet = await handleFaucetRequest(
    { method: "GET", headers: {} },
    { config: makeConfig(now, { vercelEnv: "preview", allowPreview: false }), kv, chain: client },
  );
  assert.equal(previewGet.body.status, "disabled");
  assert.equal((previewGet.body.killSwitch as { previewBlocked: boolean }).previewBlocked, true);

  const previewPost = await handleFaucetRequest(
    { method: "POST", headers: trustedHeaders(), body: { wallet } },
    { config: makeConfig(now, { vercelEnv: "preview", allowPreview: false }), kv, chain: client },
  );
  assert.equal(previewPost.status, 503);
});

test("ATA rent reserve floor triggers empty state without burning quota; simulation failure rolls back counters", async () => {
  const now = () => Date.UTC(2026, 11, 8, 12, 0, 0);
  const kv = new MemoryFaucetKv(now);
  const wallet = Keypair.generate().publicKey.toBase58();

  // Balance just 1 lamport below GRANT + ATA_RENT + FEE + RESERVE_FLOOR -> 503 empty, zero quota consumed
  const lowSol = makeMockChain({
    async getFaucetBalances() {
      return {
        solLamports: GRANT_SOL_LAMPORTS + ATA_RENT_LAMPORTS + TX_FEE_BUFFER_LAMPORTS + RESERVE_FLOOR_LAMPORTS - 1,
        musdcBase: GRANT_MUSDC_BASE * 10n,
      };
    },
  });
  assert.equal(MIN_FAUCET_SOL_LAMPORTS, GRANT_SOL_LAMPORTS + ATA_RENT_LAMPORTS + TX_FEE_BUFFER_LAMPORTS + RESERVE_FLOOR_LAMPORTS);
  const emptyRes = await handleFaucetRequest(
    { method: "POST", headers: trustedHeaders(), body: { wallet } },
    { config: makeConfig(now), kv, chain: lowSol.client },
  );
  assert.equal(emptyRes.status, 503);
  assert.equal(emptyRes.body.status, "empty");
  assert.equal((emptyRes.body.fallbacks as { solanaFaucet: string }).solanaFaucet, "https://faucet.solana.com/");
  assert.equal(kv.keys().length, 0);

  // Simulation failure rolls back wallet, IP, and global counters cleanly
  let shouldFail = true;
  const flaky = makeMockChain({
    async sendGrant(params) {
      if (shouldFail) throw new Error("Simulation failed");
      return { signature: `ok-${params.recipient.slice(0, 6)}` };
    },
  });
  const failRes = await handleFaucetRequest(
    { method: "POST", headers: trustedHeaders("203.0.113.88"), body: { wallet } },
    { config: makeConfig(now), kv, chain: flaky.client },
  );
  assert.equal(failRes.status, 502);
  const stateAfterFail = await kv.getState("2026-12-08");
  assert.equal(stateAfterFail.globalUsed, 0);

  // Retry succeeds because quota was rolled back
  shouldFail = false;
  const okRetry = await handleFaucetRequest(
    { method: "POST", headers: trustedHeaders("203.0.113.88"), body: { wallet } },
    { config: makeConfig(now), kv, chain: flaky.client },
  );
  assert.equal(okRetry.status, 200);

  // Secret hygiene check on responses
  const serialized = JSON.stringify([emptyRes, failRes, okRetry]);
  assert.ok(!serialized.includes(SECRET_ADMIN), "admin token leaked");
  assert.ok(!serialized.includes(SECRET_SALT), "ip salt leaked");
  assert.ok(!serialized.includes("203.0.113.88"), "raw ip leaked");
});

test("zero-dependency Ed25519 curve check, ATA derivation, and signed legacy tx match @solana/web3.js + @solana/spl-token byte-for-byte", () => {
  const faucet = Keypair.generate();
  const recipient = Keypair.generate().publicKey;

  // 1. Curve check parity on 20 random keypairs and 20 PDAs
  for (let i = 0; i < 20; i++) {
    const k = Keypair.generate().publicKey;
    assert.equal(isOnEd25519Curve(k.toBytes()), PublicKey.isOnCurve(k.toBytes()));
    const [pda] = PublicKey.findProgramAddressSync([Buffer.from(`seed-${i}`)], RT_PROGRAM_ID);
    assert.equal(isOnEd25519Curve(pda.toBytes()), PublicKey.isOnCurve(pda.toBytes()));
    assert.equal(isOnEd25519Curve(pda.toBytes()), false);
  }

  // 2. ATA derivation parity
  const ata1 = deriveAssociatedTokenAddress(recipient.toBase58(), MUSDC_MINT_STR);
  const ata2 = getAssociatedTokenAddressSync(MUSDC_MINT, recipient).toBase58();
  assert.equal(ata1, ata2);

  // 3. Full signed legacy Transaction byte-for-byte parity (System transfer + CreateATAIdempotent + SPL transfer)
  const blockhash = Keypair.generate().publicKey.toBase58();
  const srcAta = getAssociatedTokenAddressSync(MUSDC_MINT, faucet.publicKey);
  const dstAta = new PublicKey(ata2);

  const web3Tx = new Transaction().add(
    SystemProgram.transfer({ fromPubkey: faucet.publicKey, toPubkey: recipient, lamports: GRANT_SOL_LAMPORTS }),
    createAssociatedTokenAccountIdempotentInstruction(faucet.publicKey, dstAta, recipient, MUSDC_MINT),
    createTransferInstruction(srcAta, dstAta, faucet.publicKey, GRANT_MUSDC_BASE),
  );
  web3Tx.feePayer = faucet.publicKey;
  web3Tx.recentBlockhash = blockhash;
  web3Tx.sign(faucet);
  const web3Bytes = web3Tx.serialize();

  const rawBytes = buildSignedLegacyTx({
    feePayer: faucet.publicKey.toBase58(),
    secretKey64: faucet.secretKey,
    recentBlockhash: blockhash,
    instructions: [
      buildSystemTransferRawIx(faucet.publicKey.toBase58(), recipient.toBase58(), GRANT_SOL_LAMPORTS),
      buildCreateAtaIdempotentRawIx(faucet.publicKey.toBase58(), ata1, recipient.toBase58(), MUSDC_MINT_STR),
      buildSplTransferRawIx(srcAta.toBase58(), ata1, faucet.publicKey.toBase58(), GRANT_MUSDC_BASE),
    ],
  });

  assert.equal(rawBytes.toString("hex"), web3Bytes.toString("hex"));
});
