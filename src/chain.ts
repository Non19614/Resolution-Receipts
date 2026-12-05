import fs from "node:fs";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  Transaction,
} from "@solana/web3.js";
import { AnchorProvider, BN, Program, Wallet, type Idl } from "@anchor-lang/core";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  METAPLEX_PROGRAM_ID,
  PmAmmClient,
  deriveMarketPda,
  deriveMarketVault,
  deriveMetadataPda,
  deriveNoMint,
  deriveYesMint,
  i80f48ToNumber,
  priceFromReserves,
  randomU48,
} from "@pm-amm/sdk";
import idl from "./idl/resolution_trust.json";
import { MUSDC_MINT, PM_AMM_FAUCET, PM_AMM_ID, RPC_URL, RT_PROGRAM_ID, SOL_USD_PUSH, WALLET_PATH } from "./config";
import { type PriceRuleParams, marketName, rulesHash, sourcesHash } from "./rules";
import { anchorSubject, subjectHash } from "./scorer";
import { subscoresForChain, type AnyResult } from "./scorer";

export function loadWallet(path = WALLET_PATH): Keypair {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path, "utf8"))));
}

export function connection() {
  return new Connection(RPC_URL, "confirmed");
}

export const hasWallet = () => fs.existsSync(WALLET_PATH);

/**
 * Provider signing with the configured wallet. Without a wallet file the
 * provider is read-only (a throwaway key that is never funded), so judges can
 * run every read command without any setup.
 */
export function provider(kp = hasWallet() ? loadWallet() : Keypair.generate()) {
  return new AnchorProvider(connection(), new Wallet(kp), { commitment: "confirmed", preflightCommitment: "confirmed" });
}

export function rtProgram(p: AnchorProvider) {
  return new Program(idl as Idl, p);
}

export const authorityPda = () => PublicKey.findProgramAddressSync([Buffer.from("authority")], RT_PROGRAM_ID)[0];
export const recordPda = (pmMarket: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from("record"), pmMarket.toBuffer()], RT_PROGRAM_ID)[0];
export const evidencePda = (pmMarket: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from("evidence"), pmMarket.toBuffer()], RT_PROGRAM_ID)[0];
export const scorePda = (anchorer: PublicKey, subject: string) =>
  PublicKey.findProgramAddressSync([Buffer.from("score"), anchorer.toBuffer(), subjectHash(subject)], RT_PROGRAM_ID)[0];

/** Lamports moved to the authority PDA so it can pay pm-AMM's market, mint, vault and metadata rent. */
const AUTHORITY_FUNDING = 30_000_000;

export interface Created {
  pmMarket: PublicKey;
  record: PublicKey;
  marketId: bigint;
  createSig: string;
  depositSig: string | null;
  rulesHash: string;
  sourcesHash: string;
}

export async function createMarket(
  p: AnchorProvider,
  rule: PriceRuleParams,
  initialPriceBps: number,
  depositUsdc: number,
): Promise<Created> {
  const program = rtProgram(p);
  const marketId = BigInt(randomU48().toString());
  const pmMarket = deriveMarketPda(PM_AMM_ID, marketId);
  const yesMint = deriveYesMint(PM_AMM_ID, pmMarket);
  const noMint = deriveNoMint(PM_AMM_ID, pmMarket);
  const authority = authorityPda();
  const rh = rulesHash(rule, 2);
  const sh = sourcesHash(rule, 2);

  const ix = await program.methods
    .createMarket(
      new BN(marketId.toString()),
      new BN(rule.endTs),
      marketName(rule),
      initialPriceBps,
      [...rh],
      [...sh],
      [...Buffer.from(rule.feedId, "hex")],
      new BN(rule.strike.toString()),
      rule.strikeExpo,
      rule.windowSecs,
      rule.maxConfBps,
    )
    .accountsStrict({
      creator: p.wallet.publicKey,
      record: recordPda(pmMarket),
      evidence: evidencePda(pmMarket),
      authority,
      pmMarket,
      collateralMint: MUSDC_MINT,
      yesMint,
      noMint,
      vault: deriveMarketVault(PM_AMM_ID, pmMarket),
      yesMetadata: deriveMetadataPda(yesMint, METAPLEX_PROGRAM_ID),
      noMetadata: deriveMetadataPda(noMint, METAPLEX_PROGRAM_ID),
      tokenMetadataProgram: METAPLEX_PROGRAM_ID,
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
      rent: SYSVAR_RENT_PUBKEY,
      pmAmmProgram: PM_AMM_ID,
    })
    .instruction();

  // Two transactions: the combined one exceeds the 1232-byte transaction limit once the evidence account is added.
  // 1) fund the authority PDA and give it an mUSDC account (pm-AMM sends half of each swap fee there and
  //    rejects swaps if it does not exist); 2) create the market.
  await p.sendAndConfirm(
    new Transaction().add(
      SystemProgram.transfer({ fromPubkey: p.wallet.publicKey, toPubkey: authority, lamports: AUTHORITY_FUNDING }),
      createAssociatedTokenAccountIdempotentInstruction(
        p.wallet.publicKey,
        getAssociatedTokenAddressSync(MUSDC_MINT, authority, true),
        authority,
        MUSDC_MINT,
      ),
    ),
    [],
    { commitment: "confirmed" },
  );
  const createSig = await p.sendAndConfirm(
    new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 600_000 }), ix),
    [],
    { commitment: "confirmed" },
  );

  let depositSig: string | null = null;
  if (depositUsdc > 0) {
    await ensureMusdc(p, depositUsdc);
    depositSig = await pmClient(p).send.depositLiquidity(pmMarket, depositUsdc);
  }
  return {
    pmMarket,
    record: recordPda(pmMarket),
    marketId,
    createSig,
    depositSig,
    rulesHash: rh.toString("hex"),
    sourcesHash: sh.toString("hex"),
  };
}

export function pmClient(p: AnchorProvider) {
  return PmAmmClient.fromProvider(p, PM_AMM_ID, MUSDC_MINT);
}

/** Top up devnet mUSDC from the pm-AMM hackathon faucet if the wallet holds less than `needUsdc`. */
export async function ensureMusdc(p: AnchorProvider, needUsdc: number) {
  const ata = getAssociatedTokenAddressSync(MUSDC_MINT, p.wallet.publicKey);
  const have = await getAccount(p.connection, ata).then((a) => Number(a.amount) / 1e6).catch(() => 0);
  if (have >= needUsdc) return;
  const res = await fetch(PM_AMM_FAUCET, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: p.wallet.publicKey.toBase58() }),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`mUSDC faucet: HTTP ${res.status} ${body}`);
  const { signature } = JSON.parse(body) as { signature?: string };
  if (signature) await p.connection.confirmTransaction(signature, "confirmed");
}

export async function anchorScore(p: AnchorProvider, r: AnyResult): Promise<string> {
  const program = rtProgram(p);
  const key = anchorSubject(r.subject, r.methodVersion);
  return program.methods
    .anchorScore(
      [...subjectHash(key)],
      r.methodVersion,
      r.score,
      subscoresForChain(r),
      [...Buffer.from(r.inputsHash, "hex")],
    )
    .accountsStrict({
      anchorer: p.wallet.publicKey,
      score: scorePda(p.wallet.publicKey, key),
      systemProgram: SystemProgram.programId,
    })
    .rpc({ commitment: "confirmed" });
}

/** Legacy settlement for markets created before M2 (no evidence account). */
export async function resolveMarket(p: AnchorProvider, pmMarket: PublicKey, priceUpdate = SOL_USD_PUSH): Promise<string> {
  const program = rtProgram(p);
  return program.methods
    .resolve()
    .accountsStrict({
      settler: p.wallet.publicKey,
      record: recordPda(pmMarket),
      pmMarket,
      authority: authorityPda(),
      priceUpdate,
      evidence: evidencePda(pmMarket),
      pmAmmProgram: PM_AMM_ID,
    })
    .rpc({ commitment: "confirmed" });
}

export async function submitEvidence(p: AnchorProvider, pmMarket: PublicKey, priceUpdate = SOL_USD_PUSH): Promise<string> {
  return rtProgram(p)
    .methods.submitEvidence()
    .accountsStrict({ settler: p.wallet.publicKey, record: recordPda(pmMarket), evidence: evidencePda(pmMarket), priceUpdate })
    .rpc({ commitment: "confirmed" });
}

export async function finalizeMarket(p: AnchorProvider, pmMarket: PublicKey): Promise<string> {
  return rtProgram(p)
    .methods.finalize()
    .accountsStrict({
      settler: p.wallet.publicKey,
      record: recordPda(pmMarket),
      evidence: evidencePda(pmMarket),
      pmMarket,
      authority: authorityPda(),
      pmAmmProgram: PM_AMM_ID,
    })
    .rpc({ commitment: "confirmed" });
}

export interface EvidenceAccount {
  pmMarket: PublicKey;
  bestPublishTime: BN;
  price: BN;
  conf: BN;
  expo: number;
  postedSlot: BN;
  yes: boolean;
  submitter: PublicKey;
  submissions: number;
}

/** The market's evidence account, or null for a legacy market (no evidence account exists). */
export async function fetchEvidence(p: AnchorProvider, pmMarket: PublicKey): Promise<EvidenceAccount | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((await (rtProgram(p).account as any).evidence.fetchNullable(evidencePda(pmMarket))) as EvidenceAccount) ?? null;
}

export interface RecordAccount {
  creator: PublicKey;
  pmMarket: PublicKey;
  marketId: BN;
  rulesHash: number[];
  sourcesHash: number[];
  feedId: number[];
  strike: BN;
  strikeExpo: number;
  endTs: BN;
  windowSecs: number;
  maxConfBps: number;
  committedTs: BN;
  committedSlot: BN;
  outcome: number;
  settlePrice: BN;
  settleConf: BN;
  settleExpo: number;
  settlePublishTime: BN;
  settlePostedSlot: BN;
  settleSlot: BN;
  settler: PublicKey;
}

export interface ScoreAnchorAccount {
  anchorer: PublicKey;
  subject: number[];
  methodVersion: number;
  score: number;
  subscores: number[];
  inputsHash: number[];
  slot: BN;
  ts: BN;
  count: number;
}

export async function fetchRecord(p: AnchorProvider, pmMarket: PublicKey): Promise<RecordAccount | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((await (rtProgram(p).account as any).record.fetchNullable(recordPda(pmMarket))) as RecordAccount) ?? null;
}

export async function fetchScoreAnchor(p: AnchorProvider, anchorer: PublicKey, subject: string): Promise<ScoreAnchorAccount | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((await (rtProgram(p).account as any).scoreAnchor.fetchNullable(scorePda(anchorer, subject))) as ScoreAnchorAccount) ?? null;
}

/** Current pm-AMM YES price (0..1) from on-chain reserves, per the pm-AMM HACKATHON.md formula. */
export async function pmMarketState(p: AnchorProvider, pmMarket: PublicKey) {
  const m = await pmClient(p).fetchMarket(pmMarket);
  if (!m) throw new Error(`pm-AMM market ${pmMarket.toBase58()} not found`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const a = m as any;
  const endTs = Number(a.endTs.toString());
  const now = Math.floor(Date.now() / 1000);
  const remaining = Math.max(0, endTs - now);
  const lEff = i80f48ToNumber(a.lZero) * Math.sqrt(remaining);
  const yesPrice = remaining > 0 ? priceFromReserves(i80f48ToNumber(a.reserveYes), i80f48ToNumber(a.reserveNo), lEff) : null;
  return {
    authority: a.authority as PublicKey,
    endTs,
    resolved: Boolean(a.resolved),
    winningSide: Number(a.winningSide),
    initialPriceBps: Number(a.initialPriceBps),
    totalLpShares: a.totalLpShares.toString() as string,
    yesPrice,
    observedAt: now,
  };
}
