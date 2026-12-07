/** Transaction building and account access that runs in Node and in the browser. Node-only wallet loading lives in chain.ts. */
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  Transaction,
} from "@solana/web3.js";
import { AnchorProvider, BN, Program, type Idl } from "@anchor-lang/core";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  METAPLEX_PROGRAM_ID,
  PmAmmClient,
  capitalPhi,
  deriveMarketPda,
  deriveMarketVault,
  deriveMetadataPda,
  deriveNoMint,
  deriveYesMint,
  i80f48ToNumber,
  phi,
  priceFromReserves,
  randomU48,
} from "@pm-amm/sdk";
import idl from "./idl/resolution_trust.json";
import { MUSDC_MINT, PM_AMM_FAUCET, PM_AMM_ID, RT_PROGRAM_ID, SOL_USD_PUSH } from "./constants";
import { type PriceRuleParams, marketName, rulesHash, sourcesHash } from "./rules";
import { anchorSubject, subjectHash } from "./scorer";
import { subscoresForChain, type AnyResult } from "./scorer";

export function rtProgram(p: AnchorProvider) {
  return new Program(idl as Idl, p);
}

import { authorityPda, evidencePda, recordPda, scorePda } from "./pdas";
export { authorityPda, evidencePda, recordPda, scorePda };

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
  /** Optional progress callback (the web app shows what the wallet is about to ask for). */
  onStep?: (step: "fund" | "create" | "deposit", detail: string) => void,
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
  onStep?.("fund", "Approve 1 of 3: fund the program's authority account and its USDC account (small fees and rent)");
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
  onStep?.("create", "Approve 2 of 3: commit the rules and sources hashes and create the market");
  const createSig = await p.sendAndConfirm(
    new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 600_000 }), ix),
    [],
    { commitment: "confirmed" },
  );

  let depositSig: string | null = null;
  if (depositUsdc > 0) {
    onStep?.("deposit", `Approve 3 of 3: add ${depositUsdc} test USDC of liquidity (the faucet tops you up if you have less)`);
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

/** Void an unsettled market whose settlement window and void delay passed with no valid evidence. Permissionless. */
export async function voidMarket(p: AnchorProvider, pmMarket: PublicKey): Promise<string> {
  return rtProgram(p)
    .methods.voidMarket()
    .accountsStrict({
      settler: p.wallet.publicKey,
      record: recordPda(pmMarket),
      evidence: evidencePda(pmMarket),
      pmMarket,
      pmAmmProgram: PM_AMM_ID,
    })
    .rpc({ commitment: "confirmed" });
}

export interface ReturnedLiquidity {
  claimSig: string | null;
  redeemSig: string | null;
  returnedUsdc: number;
  remainingYes: number;
  remainingNo: number;
}

/**
 * Reclaim an LP's liquidity from a voided (expired, unresolved) pm-AMM market:
 * ensures YES/NO ATAs exist, triggers pm-AMM accrue + claim_lp_residuals, then calls redeem_pair
 * to burn matched YES+NO pairs 1:1 back to mUSDC from the vault.
 */
export async function returnVoidedLiquidity(p: AnchorProvider, pmMarket: PublicKey): Promise<ReturnedLiquidity> {
  const sdk = pmClient(p);
  const owner = p.wallet.publicKey;
  const yesMint = deriveYesMint(PM_AMM_ID, pmMarket);
  const noMint = deriveNoMint(PM_AMM_ID, pmMarket);
  const yesAta = getAssociatedTokenAddressSync(yesMint, owner);
  const noAta = getAssociatedTokenAddressSync(noMint, owner);
  const colAta = getAssociatedTokenAddressSync(MUSDC_MINT, owner);

  // Ensure ATAs exist before claiming residuals or redeeming pairs.
  await p.sendAndConfirm(
    new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(owner, yesAta, owner, yesMint),
      createAssociatedTokenAccountIdempotentInstruction(owner, noAta, owner, noMint),
      createAssociatedTokenAccountIdempotentInstruction(owner, colAta, owner, MUSDC_MINT),
    ),
    [],
    { commitment: "confirmed" },
  );

  // Idempotent accrue (void_market already CPIs into accrue, but safe to call again).
  try { await sdk.send.accrue(pmMarket); } catch { /* already accrued or empty */ }

  let claimSig: string | null = null;
  try {
    claimSig = await sdk.send.claimLpResiduals(pmMarket);
  } catch (e) {
    const msg = String((e as Error).message ?? e);
    if (!/NoResidualsToClaim|AccountNotInitialized|6011|3012/i.test(msg)) throw e;
  }

  const readBal = async (ata: PublicKey) => getAccount(p.connection, ata).then((a) => a.amount).catch(() => 0n);
  const yesBal = await readBal(yesAta);
  const noBal = await readBal(noAta);
  const pairs = yesBal < noBal ? yesBal : noBal;

  let redeemSig: string | null = null;
  if (pairs > 0n) {
    redeemSig = await sdk.send.redeemPair(pmMarket, new BN(pairs.toString()));
  }
  const afterYes = await readBal(yesAta);
  const afterNo = await readBal(noAta);
  return {
    claimSig,
    redeemSig,
    returnedUsdc: Number(pairs) / 1e6,
    remainingYes: Number(afterYes) / 1e6,
    remainingNo: Number(afterNo) / 1e6,
  };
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

/**
 * Dynamic pm-AMM reserves decay proportionally to sqrt(T - t) between `lastAccrualTs` and `now`.
 * Calling `priceFromReserves` or `estimateSwapOutput` with un-accrued reserves overestimates
 * swap output and causes on-chain SlippageExceeded (6007 / 0x1777).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function accruedReserves(a: any, nowSecs: number) {
  const endTs = Number((a.endTs ?? a.end_ts).toString());
  const lastAccrualTs = Number((a.lastAccrualTs ?? a.last_accrual_ts ?? a.startTs ?? a.start_ts).toString());
  const remaining = Math.max(0, endTs - nowSecs);
  const prevRemaining = Math.max(remaining, endTs - lastAccrualTs);
  const ratio = prevRemaining > 0 ? Math.sqrt(remaining / prevRemaining) : 0;
  return {
    endTs,
    remaining,
    lEff: i80f48ToNumber(a.lZero ?? a.l_zero) * Math.sqrt(remaining),
    reserveYes: i80f48ToNumber(a.reserveYes ?? a.reserve_yes) * ratio,
    reserveNo: i80f48ToNumber(a.reserveNo ?? a.reserve_no) * ratio,
  };
}

/** Implied YES probability (0..1) from decoded pm-AMM market reserves, or null once trading closed or unseeded. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function pmYesPrice(a: any, nowSecs: number): number | null {
  if (!a) return null;
  try {
    const { remaining, lEff, reserveYes, reserveNo } = accruedReserves(a, nowSecs);
    if (remaining <= 0 || lEff <= 0) return null;
    const p = priceFromReserves(reserveYes, reserveNo, lEff);
    return Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : null;
  } catch {
    return null;
  }
}

/**
 * Exact closed-form USDC output (net of 2% pm-AMM fee) for selling `sharesIn` YES or NO tokens
 * into an accrued pm-AMM pool (verified to the micro-USDC against pm_amm.so in LiteSVM).
 */
export function estimateSellOutput(reserveYes: number, reserveNo: number, lEff: number, sharesIn: number, side: "yes" | "no"): { output: number } {
  if (lEff <= 0 || sharesIn <= 0) return { output: 0 };
  if (side === "yes") {
    const u = (reserveNo - reserveYes - sharesIn) / lEff;
    const yNew = lEff * (u * capitalPhi(u) + phi(u));
    return { output: Math.max(0, (reserveNo - yNew) * 0.98) };
  }
  const u = (reserveNo + sharesIn - reserveYes) / lEff;
  const xNew = lEff * (u * capitalPhi(u) + phi(u) - u);
  return { output: Math.max(0, (reserveYes - xNew) * 0.98) };
}

/** Current pm-AMM YES price (0..1) from on-chain reserves, adjusted for time-decay accrual. */
export async function pmMarketState(p: AnchorProvider, pmMarket: PublicKey) {
  const m = await pmClient(p).fetchMarket(pmMarket);
  if (!m) throw new Error(`pm-AMM market ${pmMarket.toBase58()} not found`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const a = m as any;
  const now = Math.floor(Date.now() / 1000);
  const { endTs, remaining, lEff, reserveYes, reserveNo } = accruedReserves(a, now);
  const yesPrice = remaining > 0 ? priceFromReserves(reserveYes, reserveNo, lEff) : null;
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
