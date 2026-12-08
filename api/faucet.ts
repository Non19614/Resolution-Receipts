/**
 * GET  /api/faucet  — Public read-only status (balance, daily quota, kill-switch state).
 * POST /api/faucet  — Devnet SOL + mUSDC faucet (app-origin CORS only, Upstash KV rate limits,
 *                     devnet genesis check, simulate-before-send, confirm-after-send, rollback on failure).
 *                     Also supports authenticated admin actions via Authorization: Bearer <RT_FAUCET_ADMIN_TOKEN>.
 *
 * 100% zero-dependency Vercel serverless function (only node:crypto + fetch + Buffer) — identical to
 * api/receipt.ts and api/preview.ts — so cold starts stay fast and never hit ESM/bundle errors on Vercel.
 * Byte-for-byte parity with @solana/web3.js + @solana/spl-token is proved in test/faucet.test.ts.
 *
 * Production-only secret policy: preview deployments remain disabled unless RT_FAUCET_ALLOW_PREVIEW=true
 * with a separate throwaway key. Never logs or prints secrets.
 */
import { createHash, createHmac, createPrivateKey, sign as ed25519Sign, timingSafeEqual } from "node:crypto";

export const DEVNET_GENESIS_HASH = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
export const APP_ORIGIN = "https://resolution-trust.vercel.app";

export const RT_PROGRAM_STR = "GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP";
export const PM_AMM_STR = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";
export const PYTH_RECEIVER_STR = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ";
export const MUSDC_MINT_STR = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";
export const PM_AMM_FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
export const SYSTEM_PROGRAM_STR = "11111111111111111111111111111111";
export const TOKEN_PROGRAM_STR = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const ATA_PROGRAM_STR = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

/** Recipient grant: 0.06 SOL + 25 mUSDC (covers ~0.04 SOL market creation rent + 10-20 mUSDC LP + trades). */
export const GRANT_SOL_LAMPORTS = 60_000_000;
/** Exact SPL Token ATA rent-exempt minimum (2,039,280 lamports ≈ 0.00204 SOL). */
export const ATA_RENT_LAMPORTS = 2_039_280;
/** Transaction fee buffer per claim (0.00005 SOL). */
export const TX_FEE_BUFFER_LAMPORTS = 50_000;
/** Total faucet SOL spent on a worst-case claim (new recipient ATA created). */
export const PER_CLAIM_SOL_COST_LAMPORTS = GRANT_SOL_LAMPORTS + ATA_RENT_LAMPORTS + TX_FEE_BUFFER_LAMPORTS;
/** Reserve floor kept in faucet wallet so rent/fees never fail (0.025 SOL + 1x ATA rent buffer). */
export const RESERVE_FLOOR_LAMPORTS = 25_000_000 + ATA_RENT_LAMPORTS;
/** Minimum faucet SOL balance required to serve a full claim. */
export const MIN_FAUCET_SOL_LAMPORTS = PER_CLAIM_SOL_COST_LAMPORTS + RESERVE_FLOOR_LAMPORTS;

/** 25 mUSDC (6 decimals): 40 claims = 1,000 mUSDC = 1 third-party pm-AMM faucet refill. */
export const GRANT_MUSDC_BASE = 25_000_000n;
export const SKIP_SOL_THRESHOLD_LAMPORTS = 150_000_000; // 0.15 SOL
export const SKIP_MUSDC_THRESHOLD_BASE = 50_000_000n;   // 50 mUSDC

export const DEFAULT_DAILY_CAP = 40;
export const MAX_DAILY_CAP = 200;
export const PER_WALLET_TTL_SECS = 86_400; // 24 hours
export const PER_IP_DAILY_LIMIT = 10;
export const ADMIN_FAIL_LIMIT = 5;
export const ADMIN_FAIL_TTL_SECS = 900; // 15 minutes

/** Refused as the faucet signer so builder/keeper wallets can never be wired here by mistake. */
export const FORBIDDEN_FAUCET_PUBKEYS = new Set<string>([
  "GM432sJmbdsrr4nDFKtPVQeoE7Xss6vXLKmS4hz2iYGM", // builder
  "HN94h9hWtQWDJNEo97iwpfaq2JxyFw3ZXc4YtUdpUTc6", // Railway keeper
  "BhEhgQG5uwFwF4dv8ApSYcFo8LpAFFYqCdzneW7te1iu", // legacy local keeper
]);

const FORBIDDEN_RECIPIENTS = new Set<string>([
  RT_PROGRAM_STR,
  PM_AMM_STR,
  PYTH_RECEIVER_STR,
  MUSDC_MINT_STR,
  SYSTEM_PROGRAM_STR,
  TOKEN_PROGRAM_STR,
  ATA_PROGRAM_STR,
]);

export const FALLBACK_LINKS = {
  solanaFaucet: "https://faucet.solana.com/",
  pmAmmFaucet: PM_AMM_FAUCET_URL,
  noFundsReceipts: [
    `${APP_ORIGIN}/receipt/8MiFxK8aqBhNKrPdJfLBvz3qgC1EybZ74f2Jry2f3h9z`,
    `${APP_ORIGIN}/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr`,
    `${APP_ORIGIN}/receipt/8nNKEcRuqCqw43V1Fry1Uax5746KjaNpwbdEbesKmydQ`,
  ],
  auditUrl: `${APP_ORIGIN}/audit`,
} as const;

// ============================================================================
// Pure-Node Solana primitives (Base58, Ed25519 curve check, PDA, Legacy Tx)
// ============================================================================

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const B58_MAP = new Map<string, bigint>([...B58].map((ch, i) => [ch, BigInt(i)]));

export function encodeBase58(bytes: Uint8Array): string {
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

export function decodeBase58(str: string): Buffer | null {
  if (!str) return null;
  let n = 0n;
  for (const ch of str) {
    const v = B58_MAP.get(ch);
    if (v === undefined) return null;
    n = n * 58n + v;
  }
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.push(Number(n & 0xffn));
    n >>= 8n;
  }
  bytes.reverse();
  let leadingZeros = 0;
  for (const ch of str) {
    if (ch === "1") leadingZeros += 1;
    else break;
  }
  const out = Buffer.alloc(leadingZeros + bytes.length);
  for (let i = 0; i < bytes.length; i++) out[leadingZeros + i] = bytes[i];
  return out;
}

const ED25519_P = (1n << 255n) - 19n;
const ED25519_D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n; // -121665 / 121666 mod p

function mod(a: bigint, p: bigint = ED25519_P): bigint {
  const r = a % p;
  return r >= 0n ? r : r + p;
}

function modPow(base: bigint, exp: bigint, p: bigint = ED25519_P): bigint {
  let res = 1n;
  let b = mod(base, p);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) res = (res * b) % p;
    b = (b * b) % p;
    e >>= 1n;
  }
  return res;
}

/** Exact RFC 8032 Ed25519 compressed point decompression validity check (matches PublicKey.isOnCurve). */
export function isOnEd25519Curve(bytes: Uint8Array): boolean {
  if (bytes.length !== 32) return false;
  const signBit = (bytes[31] & 0x80) >> 7;
  let y = 0n;
  for (let i = 31; i >= 0; i--) {
    const b = i === 31 ? bytes[i] & 0x7f : bytes[i];
    y = (y << 8n) | BigInt(b);
  }
  if (y >= ED25519_P) return false;
  const y2 = (y * y) % ED25519_P;
  const u = mod(y2 - 1n);
  const v = mod(ED25519_D * y2 + 1n);
  if (v === 0n) return false;
  const x2 = mod(u * modPow(v, ED25519_P - 2n));
  if (x2 === 0n) return signBit === 0;
  // Euler's criterion: x2 is a quadratic residue mod p iff x2^((p-1)/2) === 1 (mod p)
  return modPow(x2, (ED25519_P - 1n) >> 1n) === 1n;
}

const PDA_MARKER = Buffer.from("ProgramDerivedAddress", "utf8");

export function deriveAssociatedTokenAddress(ownerStr: string, mintStr: string = MUSDC_MINT_STR): string {
  const owner = decodeBase58(ownerStr);
  const tokenProg = decodeBase58(TOKEN_PROGRAM_STR);
  const mint = decodeBase58(mintStr);
  const ataProg = decodeBase58(ATA_PROGRAM_STR);
  if (!owner || owner.length !== 32 || !tokenProg || !mint || mint.length !== 32 || !ataProg) {
    throw new Error("Invalid address for ATA derivation");
  }
  for (let nonce = 255; nonce >= 0; nonce--) {
    const hash = createHash("sha256")
      .update(owner)
      .update(tokenProg)
      .update(mint)
      .update(Buffer.from([nonce]))
      .update(ataProg)
      .update(PDA_MARKER)
      .digest();
    if (!isOnEd25519Curve(hash)) return encodeBase58(hash);
  }
  throw new Error("Could not find off-curve ATA PDA");
}

function encodeShortVec(len: number): Buffer {
  const out: number[] = [];
  let rem = len;
  while (true) {
    let elem = rem & 0x7f;
    rem >>= 7;
    if (rem === 0) {
      out.push(elem);
      break;
    }
    elem |= 0x80;
    out.push(elem);
  }
  return Buffer.from(out);
}

export interface RawInstruction {
  programId: string;
  keys: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
  data: Buffer;
}

export function buildSystemTransferRawIx(from: string, to: string, lamports: number): RawInstruction {
  const data = Buffer.alloc(12);
  data.writeUInt32LE(2, 0); // SystemInstruction::Transfer
  data.writeBigUInt64LE(BigInt(lamports), 4);
  return {
    programId: SYSTEM_PROGRAM_STR,
    keys: [
      { pubkey: from, isSigner: true, isWritable: true },
      { pubkey: to, isSigner: false, isWritable: true },
    ],
    data,
  };
}

export function buildCreateAtaIdempotentRawIx(payer: string, ata: string, owner: string, mint: string): RawInstruction {
  return {
    programId: ATA_PROGRAM_STR,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: ata, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SYSTEM_PROGRAM_STR, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_STR, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([1]), // CreateIdempotent
  };
}

export function buildSplTransferRawIx(source: string, destination: string, owner: string, amount: bigint): RawInstruction {
  const data = Buffer.alloc(9);
  data.writeUInt8(3, 0); // SPL Token Transfer
  data.writeBigUInt64LE(amount, 1);
  return {
    programId: TOKEN_PROGRAM_STR,
    keys: [
      { pubkey: source, isSigner: false, isWritable: true },
      { pubkey: destination, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: false },
    ],
    data,
  };
}

const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

/** Compiles and signs a legacy Solana Transaction (matching @solana/web3.js Transaction.serialize byte-for-byte). */
export function buildSignedLegacyTx(params: {
  feePayer: string;
  secretKey64: Uint8Array;
  recentBlockhash: string;
  instructions: RawInstruction[];
}): Buffer {
  const { feePayer, secretKey64, recentBlockhash, instructions } = params;
  const metaMap = new Map<string, { pubkey: string; isSigner: boolean; isWritable: boolean }>();
  metaMap.set(feePayer, { pubkey: feePayer, isSigner: true, isWritable: true });

  for (const ix of instructions) {
    for (const k of ix.keys) {
      const prev = metaMap.get(k.pubkey);
      if (!prev) metaMap.set(k.pubkey, { ...k });
      else {
        prev.isSigner = prev.isSigner || k.isSigner;
        prev.isWritable = prev.isWritable || k.isWritable;
      }
    }
    if (!metaMap.has(ix.programId)) {
      metaMap.set(ix.programId, { pubkey: ix.programId, isSigner: false, isWritable: false });
    }
  }

  // Exact @solana/web3.js legacy account ordering:
  // feePayer first, then writable signers, readonly signers, writable non-signers, readonly non-signers (lexicographic tie-break).
  const metas = [...metaMap.values()].sort((a, b) => {
    if (a.pubkey === feePayer) return -1;
    if (b.pubkey === feePayer) return 1;
    if (a.isSigner !== b.isSigner) return a.isSigner ? -1 : 1;
    if (a.isWritable !== b.isWritable) return a.isWritable ? -1 : 1;
    return a.pubkey.localeCompare(b.pubkey, "en", { localeMatcher: "best fit", usage: "sort", sensitivity: "variant", ignorePunctuation: false, numeric: false, caseFirst: "lower" });
  });

  const numRequiredSignatures = metas.filter((m) => m.isSigner).length;
  const numReadonlySignedAccounts = metas.filter((m) => m.isSigner && !m.isWritable).length;
  const numReadonlyUnsignedAccounts = metas.filter((m) => !m.isSigner && !m.isWritable).length;

  const indexOf = new Map<string, number>(metas.map((m, i) => [m.pubkey, i]));
  const accountBuffers = metas.map((m) => {
    const b = decodeBase58(m.pubkey);
    if (!b || b.length !== 32) throw new Error(`Invalid account pubkey ${m.pubkey}`);
    return b;
  });
  const bhBytes = decodeBase58(recentBlockhash);
  if (!bhBytes || bhBytes.length !== 32) throw new Error("Invalid recent blockhash");

  const compiledIxs = instructions.map((ix) => {
    const progIdx = indexOf.get(ix.programId)!;
    const keyIndices = Buffer.from(ix.keys.map((k) => indexOf.get(k.pubkey)!));
    return Buffer.concat([
      Buffer.from([progIdx]),
      encodeShortVec(keyIndices.length),
      keyIndices,
      encodeShortVec(ix.data.length),
      ix.data,
    ]);
  });

  const message = Buffer.concat([
    Buffer.from([numRequiredSignatures, numReadonlySignedAccounts, numReadonlyUnsignedAccounts]),
    encodeShortVec(accountBuffers.length),
    ...accountBuffers,
    bhBytes,
    encodeShortVec(compiledIxs.length),
    ...compiledIxs,
  ]);

  const privKey = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(secretKey64.subarray(0, 32))]),
    format: "der",
    type: "pkcs8",
  });
  const sig = ed25519Sign(null, message, privKey);
  return Buffer.concat([encodeShortVec(1), sig, message]);
}

// ============================================================================
// Faucet domain logic, validation, CORS, admin auth, and Upstash KV store
// ============================================================================

export interface FaucetKvState {
  killSwitchDisabled: boolean;
  dailyCapOverride: number | null;
  globalUsed: number;
}

export type ReserveQuotaResult =
  | { ok: true; globalUsed: number; dailyCap: number; ipUsed: number }
  | { ok: false; reason: "kill_switch" }
  | { ok: false; reason: "daily_cap"; used: number; dailyCap: number }
  | { ok: false; reason: "wallet_limit"; retryAfterSecs: number }
  | { ok: false; reason: "ip_limit"; ipUsed: number; ipLimit: number };

export interface FaucetKvStore {
  getState(dayKey: string): Promise<FaucetKvState>;
  reserveQuota(params: {
    dayKey: string;
    wallet: string;
    ipHash: string;
    defaultCap: number;
    ipLimit: number;
    walletTtlSecs: number;
    dayTtlSecs: number;
  }): Promise<ReserveQuotaResult>;
  rollbackQuota(params: { dayKey: string; wallet: string; ipHash: string }): Promise<void>;
  setDisabled(disabled: boolean): Promise<void>;
  setDailyCap(cap: number | null): Promise<void>;
  isAdminRateLimited(ipHash: string): Promise<{ limited: boolean; retryAfterSecs: number }>;
  recordAdminFailure(ipHash: string): Promise<{ count: number; retryAfterSecs: number }>;
  clearAdminFailures(ipHash: string): Promise<void>;
}

export interface FaucetChainClient {
  faucetPubkey: string;
  getGenesisHash(): Promise<string>;
  getFaucetBalances(): Promise<{ solLamports: number; musdcBase: bigint }>;
  getRecipientBalances(recipient: string): Promise<{ solLamports: number; musdcBase: bigint; hasMusdcAta: boolean }>;
  sendGrant(params: {
    recipient: string;
    sendSolLamports: number;
    sendMusdcBase: bigint;
    createAta: boolean;
  }): Promise<{ signature: string }>;
}

export interface FaucetConfig {
  envEnabled: boolean;
  vercelEnv?: string;
  allowPreview?: boolean;
  allowedOrigin?: string;
  ipSalt: string;
  adminToken?: string;
  nowMs?: () => number;
}

export interface FaucetHttpRequest {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface FaucetHttpResponse {
  status: number;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

export function utcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function secsUntilNextUtcDay(nowMs: number): number {
  const d = new Date(nowMs);
  const nextMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0);
  return Math.max(1, Math.ceil((nextMidnight - nowMs) / 1000));
}

export function nextUtcDayIso(nowMs: number): string {
  const d = new Date(nowMs);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0)).toISOString();
}

export function clampDailyCap(raw: number | null | undefined): number {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return DEFAULT_DAILY_CAP;
  return Math.max(0, Math.min(MAX_DAILY_CAP, Math.floor(raw)));
}

function headerValue(headers: Record<string, string | string[] | undefined>, name: string): string | null {
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() !== target || v === undefined) continue;
    const raw = Array.isArray(v) ? v[v.length - 1] : v;
    if (typeof raw === "string" && raw.trim()) return raw.trim();
  }
  return null;
}

const IP_CHAR_RE = /^[0-9a-fA-F:.]+$/;

/**
 * Extracts client IP strictly from Vercel's trusted edge headers (x-vercel-forwarded-for or x-real-ip).
 * Deliberately NEVER reads client-spoofable x-forwarded-for.
 */
export function extractTrustedClientIp(headers: Record<string, string | string[] | undefined>): string | null {
  const vercelFwd = headerValue(headers, "x-vercel-forwarded-for");
  if (vercelFwd) {
    const parts = vercelFwd.split(",").map((s) => s.trim()).filter(Boolean);
    const candidate = parts[parts.length - 1] ?? "";
    if (candidate.length >= 3 && candidate.length <= 64 && IP_CHAR_RE.test(candidate)) return candidate;
    return null;
  }
  const realIp = headerValue(headers, "x-real-ip");
  if (realIp && realIp.length >= 3 && realIp.length <= 64 && IP_CHAR_RE.test(realIp)) {
    return realIp;
  }
  return null;
}

export function hashClientIp(ip: string, salt: string): string {
  return createHmac("sha256", salt).update(ip).digest("hex").slice(0, 32);
}

export function validateRecipientAddress(
  raw: unknown,
  faucetPubkey?: string,
): { ok: true; pubkey: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: "Wallet address must be a base58 string." };
  const trimmed = raw.trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed)) {
    return { ok: false, error: "Invalid Solana wallet address." };
  }
  const bytes = decodeBase58(trimmed);
  if (!bytes || bytes.length !== 32) {
    return { ok: false, error: "Invalid Solana wallet address." };
  }
  const canonical = encodeBase58(bytes);
  if (canonical !== trimmed) return { ok: false, error: "Non-canonical Solana wallet address." };
  if (!isOnEd25519Curve(bytes)) {
    return { ok: false, error: "Off-curve PDA addresses are not eligible for faucet grants." };
  }
  if (FORBIDDEN_RECIPIENTS.has(canonical)) {
    return { ok: false, error: "Program and mint addresses are not eligible for faucet grants." };
  }
  if (faucetPubkey && canonical === faucetPubkey) {
    return { ok: false, error: "Faucet cannot send funds to itself." };
  }
  return { ok: true, pubkey: canonical };
}

/** Constant-time admin token check from Authorization Bearer header ONLY. */
export function verifyAdminToken(
  headers: Record<string, string | string[] | undefined>,
  body: unknown,
  expectedToken: string | undefined,
): { ok: true } | { ok: false; reason: "unconfigured" | "body_forbidden" | "missing" | "invalid" } {
  if (body && typeof body === "object" && ("token" in body || "adminToken" in body || "authorization" in body)) {
    return { ok: false, reason: "body_forbidden" };
  }
  if (!expectedToken || expectedToken.length < 16) return { ok: false, reason: "unconfigured" };
  const auth = headerValue(headers, "authorization");
  if (!auth) return { ok: false, reason: "missing" };
  const match = /^Bearer\s+(\S+)$/i.exec(auth);
  if (!match) return { ok: false, reason: "invalid" };
  const providedHash = createHash("sha256").update(match[1], "utf8").digest();
  const expectedHash = createHash("sha256").update(expectedToken, "utf8").digest();
  return timingSafeEqual(providedHash, expectedHash) ? { ok: true } : { ok: false, reason: "invalid" };
}

export function buildCorsHeaders(
  method: string,
  headers: Record<string, string | string[] | undefined>,
  allowedOrigin: string,
): { headers: Record<string, string>; originAllowedForPost: boolean } {
  const m = method.toUpperCase();
  const origin = headerValue(headers, "origin");
  if (m === "GET") {
    return {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Cache-Control": "no-store",
      },
      originAllowedForPost: true,
    };
  }
  const exactMatch = origin === allowedOrigin;
  const out: Record<string, string> = {
    Vary: "Origin",
    "Access-Control-Allow-Methods": exactMatch ? "GET, POST, OPTIONS" : "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Cache-Control": "no-store",
  };
  if (exactMatch) {
    out["Access-Control-Allow-Origin"] = allowedOrigin;
  }
  const originAllowedForPost = !origin || exactMatch;
  return { headers: out, originAllowedForPost };
}

function isPreviewBlocked(config: FaucetConfig): boolean {
  return config.vercelEnv === "preview" && !config.allowPreview;
}

export async function handleFaucetRequest(
  req: FaucetHttpRequest,
  deps: {
    config: FaucetConfig;
    kv: FaucetKvStore | null;
    chain: FaucetChainClient | null;
  },
): Promise<FaucetHttpResponse> {
  const { config, kv, chain } = deps;
  const nowMs = (config.nowMs ?? Date.now)();
  const allowedOrigin = (config.allowedOrigin ?? APP_ORIGIN).replace(/\/$/, "");
  const method = (req.method ?? "GET").toUpperCase();
  const cors = buildCorsHeaders(method, req.headers, allowedOrigin);

  if (method === "OPTIONS") {
    return { status: 204, headers: cors.headers, body: {} };
  }

  const dayKey = utcDayKey(nowMs);
  const dayTtlSecs = secsUntilNextUtcDay(nowMs);
  const resetAtUtc = nextUtcDayIso(nowMs);

  // ---- GET /api/faucet (public read-only telemetry for /status & UI)
  if (method === "GET") {
    const previewBlocked = isPreviewBlocked(config);
    const signerForbidden = chain ? FORBIDDEN_FAUCET_PUBKEYS.has(chain.faucetPubkey) : false;

    if (previewBlocked) {
      return {
        status: 200,
        headers: cors.headers,
        body: {
          status: "disabled",
          enabled: false,
          killSwitch: { envEnabled: false, kvDisabled: false, previewBlocked: true },
          network: "devnet",
          faucetPubkey: null,
          solBalance: null,
          musdcBalance: null,
          grant: { sol: GRANT_SOL_LAMPORTS / 1e9, musdc: Number(GRANT_MUSDC_BASE) / 1e6, ataRentSol: Number((ATA_RENT_LAMPORTS / 1e9).toFixed(5)) },
          reserveFloorSol: Number((RESERVE_FLOOR_LAMPORTS / 1e9).toFixed(5)),
          dailyCap: { used: 0, limit: DEFAULT_DAILY_CAP, remaining: 0, resetAtUtc },
          limits: { perWalletHours: 24, perIpDaily: PER_IP_DAILY_LIMIT },
          message: "Preview deployments keep the faucet disabled unless a separate throwaway key is explicitly enabled.",
          fallbacks: FALLBACK_LINKS,
        },
      };
    }

    if (!kv || !chain || signerForbidden || !config.ipSalt) {
      return {
        status: 200,
        headers: cors.headers,
        body: {
          status: "unconfigured",
          enabled: false,
          killSwitch: { envEnabled: config.envEnabled, kvDisabled: false, previewBlocked: false },
          network: "devnet",
          faucetPubkey: chain && !signerForbidden ? chain.faucetPubkey : null,
          solBalance: null,
          musdcBalance: null,
          grant: { sol: GRANT_SOL_LAMPORTS / 1e9, musdc: Number(GRANT_MUSDC_BASE) / 1e6, ataRentSol: Number((ATA_RENT_LAMPORTS / 1e9).toFixed(5)) },
          reserveFloorSol: Number((RESERVE_FLOOR_LAMPORTS / 1e9).toFixed(5)),
          dailyCap: { used: 0, limit: DEFAULT_DAILY_CAP, remaining: 0, resetAtUtc },
          limits: { perWalletHours: 24, perIpDaily: PER_IP_DAILY_LIMIT },
          message: signerForbidden ? "Faucet misconfigured (dedicated keypair required)." : "Faucet is not configured on this deployment.",
          fallbacks: FALLBACK_LINKS,
        },
      };
    }

    try {
      const [kvState, bal] = await Promise.all([kv.getState(dayKey), chain.getFaucetBalances()]);
      const dailyLimit = clampDailyCap(kvState.dailyCapOverride);
      const remaining = Math.max(0, dailyLimit - kvState.globalUsed);
      const hasSol = bal.solLamports >= MIN_FAUCET_SOL_LAMPORTS;
      const hasMusdc = bal.musdcBase >= GRANT_MUSDC_BASE;
      const active = config.envEnabled && !kvState.killSwitchDisabled;

      let status: "ready" | "disabled" | "capped" | "empty" = "ready";
      if (!active) status = "disabled";
      else if (!hasSol || !hasMusdc) status = "empty";
      else if (remaining <= 0) status = "capped";

      return {
        status: 200,
        headers: cors.headers,
        body: {
          status,
          enabled: active,
          killSwitch: {
            envEnabled: config.envEnabled,
            kvDisabled: kvState.killSwitchDisabled,
            previewBlocked: false,
          },
          network: "devnet",
          faucetPubkey: chain.faucetPubkey,
          solBalance: Number((bal.solLamports / 1e9).toFixed(4)),
          musdcBalance: Number((Number(bal.musdcBase) / 1e6).toFixed(2)),
          grant: {
            sol: GRANT_SOL_LAMPORTS / 1e9,
            musdc: Number(GRANT_MUSDC_BASE) / 1e6,
            ataRentSol: Number((ATA_RENT_LAMPORTS / 1e9).toFixed(5)),
            maxCostSol: Number((PER_CLAIM_SOL_COST_LAMPORTS / 1e9).toFixed(5)),
          },
          reserveFloorSol: Number((RESERVE_FLOOR_LAMPORTS / 1e9).toFixed(5)),
          dailyCap: {
            used: kvState.globalUsed,
            limit: dailyLimit,
            remaining,
            resetAtUtc,
          },
          limits: {
            perWalletHours: 24,
            perIpDaily: PER_IP_DAILY_LIMIT,
          },
          fallbacks: FALLBACK_LINKS,
        },
      };
    } catch {
      return {
        status: 503,
        headers: cors.headers,
        body: {
          status: "unavailable",
          enabled: false,
          error: "Could not read faucet status from devnet or KV.",
          fallbacks: FALLBACK_LINKS,
        },
      };
    }
  }

  if (method !== "POST") {
    return { status: 405, headers: cors.headers, body: { error: "Method not allowed. Use GET or POST." } };
  }

  if (!cors.originAllowedForPost) {
    return { status: 403, headers: cors.headers, body: { error: "Cross-origin POST requests are not allowed." } };
  }

  const bodyObj = req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? (req.body as Record<string, unknown>)
    : null;
  if (!bodyObj) {
    return { status: 400, headers: cors.headers, body: { error: "Expected a JSON object body." } };
  }

  const clientIp = extractTrustedClientIp(req.headers);
  if (!clientIp) {
    return {
      status: 400,
      headers: cors.headers,
      body: { error: "Missing trusted client IP header (x-vercel-forwarded-for or x-real-ip)." },
    };
  }
  if (!config.ipSalt || config.ipSalt.length < 16) {
    return { status: 503, headers: cors.headers, body: { error: "Faucet IP salt is not configured.", fallbacks: FALLBACK_LINKS } };
  }
  const ipHash = hashClientIp(clientIp, config.ipSalt);

  // ---- Admin actions: instant no-redeploy kill-switch & daily-cap adjustment
  if (typeof bodyObj.action === "string") {
    if (!kv) {
      return { status: 503, headers: cors.headers, body: { error: "KV store is not configured." } };
    }
    const rl = await kv.isAdminRateLimited(ipHash);
    if (rl.limited) {
      return {
        status: 429,
        headers: { ...cors.headers, "Retry-After": String(rl.retryAfterSecs) },
        body: { error: "Too many failed admin attempts. Try again later.", retryAfterSecs: rl.retryAfterSecs },
      };
    }
    const auth = verifyAdminToken(req.headers, bodyObj, config.adminToken);
    if (!auth.ok) {
      if (auth.reason === "body_forbidden") {
        await kv.recordAdminFailure(ipHash);
        return { status: 400, headers: cors.headers, body: { error: "Admin token must be sent in the Authorization header only." } };
      }
      if (auth.reason === "unconfigured") {
        return { status: 503, headers: cors.headers, body: { error: "Admin control is not configured." } };
      }
      const fail = await kv.recordAdminFailure(ipHash);
      return {
        status: fail.count >= ADMIN_FAIL_LIMIT ? 429 : 401,
        headers: fail.count >= ADMIN_FAIL_LIMIT ? { ...cors.headers, "Retry-After": String(fail.retryAfterSecs) } : cors.headers,
        body: { error: "Unauthorized." },
      };
    }
    await kv.clearAdminFailures(ipHash);
    if (bodyObj.action === "disable") {
      await kv.setDisabled(true);
      return { status: 200, headers: cors.headers, body: { ok: true, kvDisabled: true } };
    }
    if (bodyObj.action === "enable") {
      await kv.setDisabled(false);
      return { status: 200, headers: cors.headers, body: { ok: true, kvDisabled: false } };
    }
    if (bodyObj.action === "set_cap") {
      if (bodyObj.dailyCap === null) {
        await kv.setDailyCap(null);
        return { status: 200, headers: cors.headers, body: { ok: true, dailyCap: DEFAULT_DAILY_CAP, resetToDefault: true } };
      }
      const parsed = Number(bodyObj.dailyCap);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > MAX_DAILY_CAP) {
        return { status: 400, headers: cors.headers, body: { error: `dailyCap must be an integer between 0 and ${MAX_DAILY_CAP}.` } };
      }
      await kv.setDailyCap(parsed);
      return { status: 200, headers: cors.headers, body: { ok: true, dailyCap: parsed } };
    }
    return { status: 400, headers: cors.headers, body: { error: "Unknown admin action. Use disable, enable, or set_cap." } };
  }

  // ---- User faucet claim
  if (isPreviewBlocked(config)) {
    return {
      status: 503,
      headers: cors.headers,
      body: { status: "disabled", error: "Faucet is disabled on preview deployments.", fallbacks: FALLBACK_LINKS },
    };
  }
  if (!config.envEnabled) {
    return {
      status: 503,
      headers: cors.headers,
      body: { status: "disabled", error: "Faucet is currently disabled.", fallbacks: FALLBACK_LINKS },
    };
  }
  if (!kv || !chain) {
    return {
      status: 503,
      headers: cors.headers,
      body: { status: "unconfigured", error: "Faucet backend is not configured.", fallbacks: FALLBACK_LINKS },
    };
  }
  if (FORBIDDEN_FAUCET_PUBKEYS.has(chain.faucetPubkey)) {
    return {
      status: 500,
      headers: cors.headers,
      body: { status: "misconfigured", error: "Faucet signer cannot be the builder or keeper wallet.", fallbacks: FALLBACK_LINKS },
    };
  }

  const validated = validateRecipientAddress(bodyObj.wallet, chain.faucetPubkey);
  if (!validated.ok) {
    return { status: 400, headers: cors.headers, body: { error: validated.error } };
  }
  const recipient = validated.pubkey;

  let genesis: string;
  try {
    genesis = await chain.getGenesisHash();
  } catch {
    return { status: 503, headers: cors.headers, body: { error: "Devnet RPC unavailable.", fallbacks: FALLBACK_LINKS } };
  }
  if (genesis !== DEVNET_GENESIS_HASH) {
    return {
      status: 500,
      headers: cors.headers,
      body: { error: "Faucet refused to sign: RPC is not Solana devnet.", fallbacks: FALLBACK_LINKS },
    };
  }

  let faucetBal: { solLamports: number; musdcBase: bigint };
  let recipBal: { solLamports: number; musdcBase: bigint; hasMusdcAta: boolean };
  try {
    [faucetBal, recipBal] = await Promise.all([chain.getFaucetBalances(), chain.getRecipientBalances(recipient)]);
  } catch {
    return { status: 503, headers: cors.headers, body: { error: "Could not check devnet balances.", fallbacks: FALLBACK_LINKS } };
  }

  const sendSolLamports = recipBal.solLamports >= SKIP_SOL_THRESHOLD_LAMPORTS ? 0 : GRANT_SOL_LAMPORTS;
  const sendMusdcBase = recipBal.musdcBase >= SKIP_MUSDC_THRESHOLD_BASE ? 0n : GRANT_MUSDC_BASE;
  const createAta = sendMusdcBase > 0n && !recipBal.hasMusdcAta;

  if (sendSolLamports === 0 && sendMusdcBase === 0n) {
    return {
      status: 200,
      headers: cors.headers,
      body: {
        ok: true,
        alreadyFunded: true,
        wallet: recipient,
        message: "Wallet already has enough devnet SOL and test mUSDC to create and trade.",
      },
    };
  }

  const neededSol = sendSolLamports + (createAta ? ATA_RENT_LAMPORTS : 0) + TX_FEE_BUFFER_LAMPORTS + RESERVE_FLOOR_LAMPORTS;
  if (faucetBal.solLamports < neededSol || faucetBal.musdcBase < sendMusdcBase) {
    return {
      status: 503,
      headers: cors.headers,
      body: {
        status: "empty",
        error: "Devnet faucet is temporarily out of funds. Use the official Solana faucet or inspect pre-settled receipts without funds.",
        solBalance: Number((faucetBal.solLamports / 1e9).toFixed(4)),
        musdcBalance: Number((Number(faucetBal.musdcBase) / 1e6).toFixed(2)),
        fallbacks: FALLBACK_LINKS,
      },
    };
  }

  const reserved = await kv.reserveQuota({
    dayKey,
    wallet: recipient,
    ipHash,
    defaultCap: DEFAULT_DAILY_CAP,
    ipLimit: PER_IP_DAILY_LIMIT,
    walletTtlSecs: PER_WALLET_TTL_SECS,
    dayTtlSecs,
  });

  if (!reserved.ok) {
    if (reserved.reason === "kill_switch") {
      return {
        status: 503,
        headers: cors.headers,
        body: { status: "disabled", error: "Faucet is paused via kill switch.", fallbacks: FALLBACK_LINKS },
      };
    }
    if (reserved.reason === "daily_cap") {
      return {
        status: 429,
        headers: { ...cors.headers, "Retry-After": String(dayTtlSecs) },
        body: {
          status: "capped",
          error: `Faucet reached its daily cap (${reserved.dailyCap} claims/day). Resets at ${resetAtUtc}.`,
          retryAfterSecs: dayTtlSecs,
          resetAtUtc,
          fallbacks: FALLBACK_LINKS,
        },
      };
    }
    if (reserved.reason === "wallet_limit") {
      return {
        status: 429,
        headers: { ...cors.headers, "Retry-After": String(reserved.retryAfterSecs) },
        body: {
          status: "rate_limited",
          error: "This wallet already claimed from the faucet within the last 24 hours.",
          retryAfterSecs: reserved.retryAfterSecs,
          fallbacks: FALLBACK_LINKS,
        },
      };
    }
    return {
      status: 429,
      headers: { ...cors.headers, "Retry-After": String(dayTtlSecs) },
      body: {
        status: "rate_limited",
        error: `This network reached the daily IP limit (${reserved.ipLimit} claims/day). Resets at ${resetAtUtc}.`,
        retryAfterSecs: dayTtlSecs,
        resetAtUtc,
        fallbacks: FALLBACK_LINKS,
      },
    };
  }

  try {
    const { signature } = await chain.sendGrant({ recipient, sendSolLamports, sendMusdcBase, createAta });
    return {
      status: 200,
      headers: cors.headers,
      body: {
        ok: true,
        network: "devnet",
        wallet: recipient,
        tx: signature,
        explorerUrl: `https://explorer.solana.com/tx/${signature}?cluster=devnet`,
        granted: {
          sol: sendSolLamports / 1e9,
          musdc: Number(sendMusdcBase) / 1e6,
          ataCreated: createAta,
        },
        dailyCap: {
          used: reserved.globalUsed,
          limit: reserved.dailyCap,
          remaining: Math.max(0, reserved.dailyCap - reserved.globalUsed),
          resetAtUtc,
        },
      },
    };
  } catch (e) {
    try {
      await kv.rollbackQuota({ dayKey, wallet: recipient, ipHash });
    } catch {
      /* best-effort rollback */
    }
    const rawMsg = String((e as Error)?.message ?? "Transaction failed");
    const safeMsg = rawMsg.startsWith("Simulation failed")
      ? "Devnet faucet transaction simulation failed. Your quota was not consumed."
      : "Devnet faucet transaction failed to confirm. Your quota was not consumed.";
    return {
      status: 502,
      headers: cors.headers,
      body: { error: safeMsg, fallbacks: FALLBACK_LINKS },
    };
  }
}

// ============================================================================
// Upstash Redis REST KV Store (zero extra npm dependencies, atomic Lua EVAL)
// ============================================================================

const RESERVE_LUA = `
local disabledKey = KEYS[1]
local capKey = KEYS[2]
local globalKey = KEYS[3]
local walletKey = KEYS[4]
local ipKey = KEYS[5]

local defaultCap = tonumber(ARGV[1])
local maxCap = tonumber(ARGV[2])
local ipLimit = tonumber(ARGV[3])
local walletTtl = tonumber(ARGV[4])
local dayTtl = tonumber(ARGV[5])

if redis.call("GET", disabledKey) == "1" then
  return { "kill_switch", 0, 0, 0 }
end

local rawCap = redis.call("GET", capKey)
local cap = defaultCap
if rawCap then
  local parsed = tonumber(rawCap)
  if parsed then
    cap = math.max(0, math.min(maxCap, math.floor(parsed)))
  end
end

local globalUsed = tonumber(redis.call("GET", globalKey) or "0")
if globalUsed >= cap then
  return { "daily_cap", globalUsed, cap, 0 }
end

if redis.call("EXISTS", walletKey) == 1 then
  local ttl = redis.call("TTL", walletKey)
  if ttl < 1 then ttl = walletTtl end
  return { "wallet_limit", ttl, cap, 0 }
end

local ipUsed = tonumber(redis.call("GET", ipKey) or "0")
if ipUsed >= ipLimit then
  return { "ip_limit", ipUsed, ipLimit, 0 }
end

redis.call("SET", walletKey, "1", "EX", walletTtl)
local newGlobal = redis.call("INCR", globalKey)
if newGlobal == 1 then redis.call("EXPIRE", globalKey, dayTtl) end
local newIp = redis.call("INCR", ipKey)
if newIp == 1 then redis.call("EXPIRE", ipKey, dayTtl) end

return { "ok", newGlobal, cap, newIp }
`;

const ROLLBACK_LUA = `
local globalKey = KEYS[1]
local walletKey = KEYS[2]
local ipKey = KEYS[3]

redis.call("DEL", walletKey)
local g = tonumber(redis.call("GET", globalKey) or "0")
if g > 0 then redis.call("DECR", globalKey) end
local i = tonumber(redis.call("GET", ipKey) or "0")
if i > 0 then redis.call("DECR", ipKey) end
return 1
`;

export class UpstashRestKv implements FaucetKvStore {
  private readonly baseUrl: string;
  private readonly token: string;

  constructor(url: string, token: string) {
    this.baseUrl = url.replace(/\/$/, "");
    this.token = token;
  }

  private async command(args: (string | number)[]): Promise<unknown> {
    const res = await fetch(this.baseUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`KV HTTP ${res.status}`);
    const json = (await res.json()) as { result?: unknown; error?: string };
    if (json.error) throw new Error("KV command error");
    return json.result;
  }

  private async pipeline(cmds: (string | number)[][]): Promise<unknown[]> {
    const res = await fetch(`${this.baseUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(cmds),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`KV pipeline HTTP ${res.status}`);
    const json = (await res.json()) as { result?: unknown; error?: string }[];
    if (!Array.isArray(json)) throw new Error("KV invalid pipeline response");
    return json.map((item) => {
      if (item.error) throw new Error("KV pipeline item error");
      return item.result;
    });
  }

  async getState(dayKey: string): Promise<FaucetKvState> {
    const [disabled, rawCap, rawUsed] = await this.pipeline([
      ["GET", "rt:faucet:v1:disabled"],
      ["GET", "rt:faucet:v1:daily_cap"],
      ["GET", `rt:faucet:v1:global:${dayKey}`],
    ]);
    const capNum = rawCap !== null && rawCap !== undefined ? Number(rawCap) : null;
    return {
      killSwitchDisabled: String(disabled ?? "") === "1",
      dailyCapOverride: capNum !== null && Number.isFinite(capNum) ? capNum : null,
      globalUsed: Math.max(0, Number(rawUsed ?? 0) || 0),
    };
  }

  async reserveQuota(params: {
    dayKey: string;
    wallet: string;
    ipHash: string;
    defaultCap: number;
    ipLimit: number;
    walletTtlSecs: number;
    dayTtlSecs: number;
  }): Promise<ReserveQuotaResult> {
    const result = (await this.command([
      "EVAL",
      RESERVE_LUA,
      5,
      "rt:faucet:v1:disabled",
      "rt:faucet:v1:daily_cap",
      `rt:faucet:v1:global:${params.dayKey}`,
      `rt:faucet:v1:wallet:${params.wallet}`,
      `rt:faucet:v1:ip:${params.dayKey}:${params.ipHash}`,
      params.defaultCap,
      MAX_DAILY_CAP,
      params.ipLimit,
      params.walletTtlSecs,
      params.dayTtlSecs,
    ])) as [string, number, number, number];
    const [tag, a, b, c] = result;
    if (tag === "ok") return { ok: true, globalUsed: Number(a), dailyCap: Number(b), ipUsed: Number(c) };
    if (tag === "kill_switch") return { ok: false, reason: "kill_switch" };
    if (tag === "daily_cap") return { ok: false, reason: "daily_cap", used: Number(a), dailyCap: Number(b) };
    if (tag === "wallet_limit") return { ok: false, reason: "wallet_limit", retryAfterSecs: Number(a) };
    return { ok: false, reason: "ip_limit", ipUsed: Number(a), ipLimit: Number(b) };
  }

  async rollbackQuota(params: { dayKey: string; wallet: string; ipHash: string }): Promise<void> {
    await this.command([
      "EVAL",
      ROLLBACK_LUA,
      3,
      `rt:faucet:v1:global:${params.dayKey}`,
      `rt:faucet:v1:wallet:${params.wallet}`,
      `rt:faucet:v1:ip:${params.dayKey}:${params.ipHash}`,
    ]);
  }

  async setDisabled(disabled: boolean): Promise<void> {
    if (disabled) await this.command(["SET", "rt:faucet:v1:disabled", "1"]);
    else await this.command(["DEL", "rt:faucet:v1:disabled"]);
  }

  async setDailyCap(cap: number | null): Promise<void> {
    if (cap === null) await this.command(["DEL", "rt:faucet:v1:daily_cap"]);
    else await this.command(["SET", "rt:faucet:v1:daily_cap", String(clampDailyCap(cap))]);
  }

  async isAdminRateLimited(ipHash: string): Promise<{ limited: boolean; retryAfterSecs: number }> {
    const key = `rt:faucet:v1:admin_fail:${ipHash}`;
    const [rawCount, rawTtl] = await this.pipeline([["GET", key], ["TTL", key]]);
    const count = Number(rawCount ?? 0) || 0;
    const ttl = Math.max(1, Number(rawTtl ?? ADMIN_FAIL_TTL_SECS) || ADMIN_FAIL_TTL_SECS);
    return { limited: count >= ADMIN_FAIL_LIMIT, retryAfterSecs: ttl };
  }

  async recordAdminFailure(ipHash: string): Promise<{ count: number; retryAfterSecs: number }> {
    const key = `rt:faucet:v1:admin_fail:${ipHash}`;
    const count = Number(await this.command(["INCR", key])) || 1;
    if (count === 1) await this.command(["EXPIRE", key, ADMIN_FAIL_TTL_SECS]);
    const ttl = Math.max(1, Number(await this.command(["TTL", key])) || ADMIN_FAIL_TTL_SECS);
    return { count, retryAfterSecs: ttl };
  }

  async clearAdminFailures(ipHash: string): Promise<void> {
    await this.command(["DEL", `rt:faucet:v1:admin_fail:${ipHash}`]);
  }
}

export class MemoryFaucetKv implements FaucetKvStore {
  private readonly store = new Map<string, { value: string; expiresAt: number | null }>();
  private readonly nowMs: () => number;

  constructor(nowMs: () => number = Date.now) {
    this.nowMs = nowMs;
  }

  private get(key: string): string | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= this.nowMs()) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  private ttlSecs(key: string, fallback: number): number {
    const entry = this.store.get(key);
    if (!entry || entry.expiresAt === null) return fallback;
    return Math.max(1, Math.ceil((entry.expiresAt - this.nowMs()) / 1000));
  }

  private set(key: string, value: string, ttlSecs: number | null) {
    this.store.set(key, { value, expiresAt: ttlSecs === null ? null : this.nowMs() + ttlSecs * 1000 });
  }

  keys(): string[] {
    return [...this.store.keys()];
  }

  async getState(dayKey: string): Promise<FaucetKvState> {
    const rawCap = this.get("rt:faucet:v1:daily_cap");
    const capNum = rawCap !== null ? Number(rawCap) : null;
    return {
      killSwitchDisabled: this.get("rt:faucet:v1:disabled") === "1",
      dailyCapOverride: capNum !== null && Number.isFinite(capNum) ? capNum : null,
      globalUsed: Math.max(0, Number(this.get(`rt:faucet:v1:global:${dayKey}`) ?? 0) || 0),
    };
  }

  async reserveQuota(params: {
    dayKey: string;
    wallet: string;
    ipHash: string;
    defaultCap: number;
    ipLimit: number;
    walletTtlSecs: number;
    dayTtlSecs: number;
  }): Promise<ReserveQuotaResult> {
    if (this.get("rt:faucet:v1:disabled") === "1") return { ok: false, reason: "kill_switch" };
    const rawCap = this.get("rt:faucet:v1:daily_cap");
    const cap = rawCap !== null && Number.isFinite(Number(rawCap)) ? clampDailyCap(Number(rawCap)) : clampDailyCap(params.defaultCap);
    const gKey = `rt:faucet:v1:global:${params.dayKey}`;
    const wKey = `rt:faucet:v1:wallet:${params.wallet}`;
    const iKey = `rt:faucet:v1:ip:${params.dayKey}:${params.ipHash}`;

    const gUsed = Number(this.get(gKey) ?? 0) || 0;
    if (gUsed >= cap) return { ok: false, reason: "daily_cap", used: gUsed, dailyCap: cap };

    if (this.get(wKey) !== null) {
      return { ok: false, reason: "wallet_limit", retryAfterSecs: this.ttlSecs(wKey, params.walletTtlSecs) };
    }

    const iUsed = Number(this.get(iKey) ?? 0) || 0;
    if (iUsed >= params.ipLimit) return { ok: false, reason: "ip_limit", ipUsed: iUsed, ipLimit: params.ipLimit };

    this.set(wKey, "1", params.walletTtlSecs);
    this.set(gKey, String(gUsed + 1), params.dayTtlSecs);
    this.set(iKey, String(iUsed + 1), params.dayTtlSecs);
    return { ok: true, globalUsed: gUsed + 1, dailyCap: cap, ipUsed: iUsed + 1 };
  }

  async rollbackQuota(params: { dayKey: string; wallet: string; ipHash: string }): Promise<void> {
    const gKey = `rt:faucet:v1:global:${params.dayKey}`;
    const wKey = `rt:faucet:v1:wallet:${params.wallet}`;
    const iKey = `rt:faucet:v1:ip:${params.dayKey}:${params.ipHash}`;
    this.store.delete(wKey);
    const g = Number(this.get(gKey) ?? 0) || 0;
    if (g > 0) this.set(gKey, String(g - 1), this.ttlSecs(gKey, 86_400));
    const i = Number(this.get(iKey) ?? 0) || 0;
    if (i > 0) this.set(iKey, String(i - 1), this.ttlSecs(iKey, 86_400));
  }

  async setDisabled(disabled: boolean): Promise<void> {
    if (disabled) this.set("rt:faucet:v1:disabled", "1", null);
    else this.store.delete("rt:faucet:v1:disabled");
  }

  async setDailyCap(cap: number | null): Promise<void> {
    if (cap === null) this.store.delete("rt:faucet:v1:daily_cap");
    else this.set("rt:faucet:v1:daily_cap", String(clampDailyCap(cap)), null);
  }

  async isAdminRateLimited(ipHash: string): Promise<{ limited: boolean; retryAfterSecs: number }> {
    const key = `rt:faucet:v1:admin_fail:${ipHash}`;
    const count = Number(this.get(key) ?? 0) || 0;
    return { limited: count >= ADMIN_FAIL_LIMIT, retryAfterSecs: this.ttlSecs(key, ADMIN_FAIL_TTL_SECS) };
  }

  async recordAdminFailure(ipHash: string): Promise<{ count: number; retryAfterSecs: number }> {
    const key = `rt:faucet:v1:admin_fail:${ipHash}`;
    const prev = Number(this.get(key) ?? 0) || 0;
    const next = prev + 1;
    this.set(key, String(next), prev === 0 ? ADMIN_FAIL_TTL_SECS : this.ttlSecs(key, ADMIN_FAIL_TTL_SECS));
    return { count: next, retryAfterSecs: this.ttlSecs(key, ADMIN_FAIL_TTL_SECS) };
  }

  async clearAdminFailures(ipHash: string): Promise<void> {
    this.store.delete(`rt:faucet:v1:admin_fail:${ipHash}`);
  }
}

// ============================================================================
// Pure-fetch Solana JSON-RPC devnet client + Vercel default handler
// ============================================================================

let cachedGenesisHash: string | null = null;
let cachedGenesisRpc: string | null = null;

function loadFaucetSecret(): { secretKey64: Uint8Array; pubkey: string } | null {
  const raw = process.env.RT_FAUCET_KEY_JSON;
  if (!raw || !raw.trim()) return null;
  try {
    let cleaned = raw.trim();
    if ((cleaned.startsWith("'") && cleaned.endsWith("'")) || (cleaned.startsWith('"') && cleaned.endsWith('"'))) {
      cleaned = cleaned.slice(1, -1).trim();
    }
    if (!cleaned.startsWith("[") && /^\d+(\s*,\s*\d+){63}$/.test(cleaned)) {
      cleaned = `[${cleaned}]`;
    }
    let parsed: unknown = JSON.parse(cleaned);
    if (typeof parsed === "string") parsed = JSON.parse(parsed);
    if (!Array.isArray(parsed) || parsed.length !== 64) return null;
    const secretKey64 = Uint8Array.from(parsed);
    const pubkey = encodeBase58(secretKey64.subarray(32, 64));
    return { secretKey64, pubkey };
  } catch {
    return null;
  }
}

async function solanaRpc<T>(rpcUrl: string, method: string, params: unknown[] = []): Promise<T> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const json = (await res.json()) as { result?: T; error?: { message?: string } };
  if (json.error) throw new Error(json.error.message ?? "RPC error");
  return json.result as T;
}

async function readSplBalanceRpc(rpcUrl: string, ata: string): Promise<{ amount: bigint; exists: boolean }> {
  const info = await solanaRpc<{ value: { data?: [string, string] } | null }>(rpcUrl, "getAccountInfo", [
    ata,
    { encoding: "base64", commitment: "confirmed" },
  ]);
  const b64 = info?.value?.data?.[0];
  if (!b64) return { amount: 0n, exists: false };
  const buf = Buffer.from(b64, "base64");
  if (buf.length < 72) return { amount: 0n, exists: false };
  return { amount: buf.readBigUInt64LE(64), exists: true };
}

function buildChainClient(key: { secretKey64: Uint8Array; pubkey: string }, rpcUrl: string): FaucetChainClient {
  const faucetPubkey = key.pubkey;
  const faucetMusdcAta = deriveAssociatedTokenAddress(faucetPubkey, MUSDC_MINT_STR);

  return {
    faucetPubkey,
    async getGenesisHash(): Promise<string> {
      if (cachedGenesisHash && cachedGenesisRpc === rpcUrl) return cachedGenesisHash;
      const h = await solanaRpc<string>(rpcUrl, "getGenesisHash", []);
      cachedGenesisHash = h;
      cachedGenesisRpc = rpcUrl;
      return h;
    },
    async getFaucetBalances(): Promise<{ solLamports: number; musdcBase: bigint }> {
      const [balRes, musdc] = await Promise.all([
        solanaRpc<{ value: number }>(rpcUrl, "getBalance", [faucetPubkey, { commitment: "confirmed" }]),
        readSplBalanceRpc(rpcUrl, faucetMusdcAta),
      ]);
      return { solLamports: balRes.value ?? 0, musdcBase: musdc.amount };
    },
    async getRecipientBalances(recipient: string): Promise<{ solLamports: number; musdcBase: bigint; hasMusdcAta: boolean }> {
      const ata = deriveAssociatedTokenAddress(recipient, MUSDC_MINT_STR);
      const [balRes, ataInfo] = await Promise.all([
        solanaRpc<{ value: number }>(rpcUrl, "getBalance", [recipient, { commitment: "confirmed" }]),
        readSplBalanceRpc(rpcUrl, ata),
      ]);
      return { solLamports: balRes.value ?? 0, musdcBase: ataInfo.amount, hasMusdcAta: ataInfo.exists };
    },
    async sendGrant({ recipient, sendSolLamports, sendMusdcBase, createAta }) {
      if (FORBIDDEN_FAUCET_PUBKEYS.has(faucetPubkey)) {
        throw new Error("Refused forbidden faucet signer");
      }
      const recipientAta = deriveAssociatedTokenAddress(recipient, MUSDC_MINT_STR);
      const instructions: RawInstruction[] = [];
      if (sendSolLamports > 0) {
        instructions.push(buildSystemTransferRawIx(faucetPubkey, recipient, sendSolLamports));
      }
      if (sendMusdcBase > 0n) {
        if (createAta) {
          instructions.push(buildCreateAtaIdempotentRawIx(faucetPubkey, recipientAta, recipient, MUSDC_MINT_STR));
        }
        instructions.push(buildSplTransferRawIx(faucetMusdcAta, recipientAta, faucetPubkey, sendMusdcBase));
      }

      const bhRes = await solanaRpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>(
        rpcUrl,
        "getLatestBlockhash",
        [{ commitment: "confirmed" }],
      );
      const rawTx = buildSignedLegacyTx({
        feePayer: faucetPubkey,
        secretKey64: key.secretKey64,
        recentBlockhash: bhRes.value.blockhash,
        instructions,
      });
      const txBase64 = rawTx.toString("base64");

      // 1. Simulate before sending
      const sim = await solanaRpc<{ value: { err: unknown } }>(rpcUrl, "simulateTransaction", [
        txBase64,
        { encoding: "base64", commitment: "confirmed" },
      ]);
      if (sim?.value?.err !== null) {
        throw new Error("Simulation failed");
      }

      // 2. Send
      const signature = await solanaRpc<string>(rpcUrl, "sendTransaction", [
        txBase64,
        { encoding: "base64", skipPreflight: false, preflightCommitment: "confirmed" },
      ]);

      // 3. Confirm (poll up to ~20s)
      const deadline = Date.now() + 20_000;
      while (Date.now() < deadline) {
        const statuses = await solanaRpc<{ value: ({ err: unknown; confirmationStatus?: string } | null)[] }>(
          rpcUrl,
          "getSignatureStatuses",
          [[signature], { searchTransactionHistory: false }],
        );
        const st = statuses?.value?.[0];
        if (st) {
          if (st.err !== null) throw new Error("Confirmation failed");
          if (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized") {
            return { signature };
          }
        }
        await new Promise((r) => setTimeout(r, 900));
      }
      throw new Error("Confirmation failed");
    },
  };
}

interface VercelReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelRes {
  status(code: number): VercelRes;
  setHeader(k: string, v: string): void;
  json(body: unknown): void;
  end(): void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  const rpcUrl = (process.env.RT_FAUCET_RPC_URL ?? "https://api.devnet.solana.com").trim();
  const kvUrl = (process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL ?? "").trim();
  const kvToken = (process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN ?? "").trim();
  const kv = kvUrl && kvToken ? new UpstashRestKv(kvUrl, kvToken) : null;

  const key = loadFaucetSecret();
  const chain = key ? buildChainClient(key, rpcUrl) : null;

  const config: FaucetConfig = {
    envEnabled: process.env.RT_FAUCET_ENABLED === "true",
    vercelEnv: process.env.VERCEL_ENV,
    allowPreview: process.env.RT_FAUCET_ALLOW_PREVIEW === "true",
    allowedOrigin: (process.env.RT_FAUCET_ALLOWED_ORIGIN ?? APP_ORIGIN).trim(),
    ipSalt: (process.env.RT_FAUCET_IP_SALT ?? "").trim(),
    adminToken: (process.env.RT_FAUCET_ADMIN_TOKEN ?? "").trim() || undefined,
  };

  let parsedBody = req.body;
  if (typeof parsedBody === "string" && parsedBody.trim()) {
    try {
      parsedBody = JSON.parse(parsedBody);
    } catch {
      parsedBody = null;
    }
  }

  const out = await handleFaucetRequest(
    {
      method: req.method ?? "GET",
      headers: req.headers ?? {},
      body: parsedBody,
    },
    { config, kv, chain },
  );

  for (const [k, v] of Object.entries(out.headers)) {
    res.setHeader(k, v);
  }
  if (out.status === 204) {
    res.status(204).end();
    return;
  }
  res.status(out.status).json(out.body);
}
