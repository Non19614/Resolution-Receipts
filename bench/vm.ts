/**
 * LiteSVM harness for the settlement attack bench. Everything here is offline and keyless:
 * keypairs are derived from fixed names, programs are loaded from bench/fixtures (hash-checked),
 * and Pyth price accounts are fabricated with setAccount.
 */
import fs from "node:fs";
import path from "node:path";
import { Clock, LiteSVM } from "litesvm";
import { getTransactionDecoder } from "@solana/kit";
import {
  ComputeBudgetProgram,
  Keypair,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { BN, BorshAccountsCoder, BorshInstructionCoder, type Idl } from "@anchor-lang/core";
import { AccountLayout, MintLayout, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { METAPLEX_PROGRAM_ID, deriveLpPosition, deriveMarketPda, deriveMarketVault, deriveMetadataPda, deriveNoMint, deriveYesMint } from "@pm-amm/sdk";
import idl from "../src/idl/resolution_trust.json";
import pmIdl from "../src/idl/pm_amm.json";
import { PM_AMM_ID, PYTH_RECEIVER_ID, RT_PROGRAM_ID, SOL_USD_FEED_ID } from "../src/config";
import { sha256, sha256Hex } from "../src/hash";
import { marketName, rulesHash, sourcesHash, type PriceRuleParams } from "../src/rules";

export const FIXTURE_DIR = path.join(__dirname, "fixtures");
export const FIXTURES = {
  "resolution_trust.so": { programId: RT_PROGRAM_ID, source: "target/deploy/resolution_trust.so (built from programs/resolution_trust)" },
  "pm_amm.so": { programId: PM_AMM_ID, source: "solana program dump GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y --url devnet" },
  "mpl_token_metadata.so": {
    programId: METAPLEX_PROGRAM_ID,
    source: "solana program dump metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s --url devnet",
  },
} as const;

/** Pinned sha256 of each fixture. The bench refuses to run if any file differs. */
export const FIXTURE_SHA256: Record<keyof typeof FIXTURES, string> = {
  "resolution_trust.so": "b6baff3465f346352deaad7fe1cdd73b8fff966989afa07f5d39534f0b48bf19",
  "pm_amm.so": "f8c52a12d4355fd6f1b9d82fd1e593513d7492791ec47f7e293cf697f5063460",
  "mpl_token_metadata.so": "bb0842f6d5740eabe8f9fb3b723b9ecd89cadf9f48ef9ad6a9dc6cfa8a9658e4",
};

export function verifyFixtures(dir: string = FIXTURE_DIR): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of Object.keys(FIXTURES) as (keyof typeof FIXTURES)[]) {
    const p = path.join(dir, name);
    if (!fs.existsSync(p)) throw new Error(`bench fixture missing: ${p}`);
    const h = sha256Hex(fs.readFileSync(p));
    if (h !== FIXTURE_SHA256[name]) throw new Error(`bench fixture ${name} hash mismatch: expected ${FIXTURE_SHA256[name]}, got ${h}. Refusing to run.`);
    out[name] = h;
  }
  return out;
}

export const kp = (name: string) => Keypair.fromSeed(sha256(`bench|${name}`));

/** Lamports moved to the authority PDA before create_market. 30M per market on devnet only works because it accumulates; a fresh VM needs more. */
const AUTHORITY_FUNDING = 100_000_000;
export const T0 = 1_790_000_000; // the VM clock when a bench run starts (arbitrary, fixed)
export const COLLATERAL_MINT = kp("collateral-mint").publicKey; // mock 6-decimal collateral

const ixCoder = new BorshInstructionCoder(idl as Idl);
const pmIxCoder = new BorshInstructionCoder(pmIdl as Idl);
const acctCoder = new BorshAccountsCoder(idl as Idl);
const IDL_IX = (idl as unknown as { instructions: { name: string; accounts: { name: string; writable?: boolean; signer?: boolean; address?: string }[] }[] }).instructions;

export const RT_ERRORS: Record<number, string> = Object.fromEntries(
  (idl as unknown as { errors: { code: number; name: string }[] }).errors.map((e) => [e.code, e.name]),
);

export const authorityPda = () => PublicKey.findProgramAddressSync([Buffer.from("authority")], RT_PROGRAM_ID)[0];
export const recordPda = (pm: PublicKey) => PublicKey.findProgramAddressSync([Buffer.from("record"), pm.toBuffer()], RT_PROGRAM_ID)[0];
export const evidencePda = (pm: PublicKey) => PublicKey.findProgramAddressSync([Buffer.from("evidence"), pm.toBuffer()], RT_PROGRAM_ID)[0];
export const scorePda = (anchorer: PublicKey, subject: Buffer) =>
  PublicKey.findProgramAddressSync([Buffer.from("score"), anchorer.toBuffer(), subject], RT_PROGRAM_ID)[0];

/** Build an RT instruction from the IDL: account order, writable and signer flags come from the IDL. */
export function rtIx(name: string, args: Record<string, unknown>, accounts: Record<string, PublicKey>): TransactionInstruction {
  const def = IDL_IX.find((i) => i.name === name);
  if (!def) throw new Error(`no such instruction ${name}`);
  return new TransactionInstruction({
    programId: RT_PROGRAM_ID,
    keys: def.accounts.map((a) => {
      const pk = accounts[a.name] ?? (a.address ? new PublicKey(a.address) : undefined);
      if (!pk) throw new Error(`missing account ${a.name} for ${name}`);
      return { pubkey: pk, isSigner: !!a.signer, isWritable: !!a.writable };
    }),
    data: ixCoder.encode(name, args),
  });
}

export interface PythOpts {
  feedId?: string;
  price?: bigint;
  conf?: bigint;
  expo?: number;
  publishTime: number;
  prevPublishTime?: number;
  postedSlot?: bigint;
  /** 1 = Full (default), 0 = Partial. */
  verification?: 0 | 1;
  owner?: PublicKey;
  discriminator?: Buffer;
  /** Cut the account data to this many bytes. */
  truncateTo?: number;
  /** Fill the whole account with this byte instead of a layout. */
  garbageByte?: number;
}

const PYTH_DISC = Buffer.from([34, 241, 35, 99, 157, 126, 244, 205]);
export const PYTH_LEN = 134;

/** Fabricate a Pyth PriceUpdateV2 account body (layout mirrors src/pyth.ts and rule.rs). */
export function pythData(o: PythOpts): Buffer {
  const b = Buffer.alloc(PYTH_LEN);
  if (o.garbageByte !== undefined) {
    b.fill(o.garbageByte);
    return b.subarray(0, o.truncateTo ?? PYTH_LEN);
  }
  (o.discriminator ?? PYTH_DISC).copy(b, 0);
  Buffer.alloc(32, 9).copy(b, 8); // write authority (unchecked)
  b[40] = o.verification ?? 1;
  let p = 41;
  Buffer.from(o.feedId ?? SOL_USD_FEED_ID, "hex").copy(b, p);
  p += 32;
  b.writeBigInt64LE(o.price ?? 5_600_000_000n, p);
  b.writeBigUInt64LE(o.conf ?? 1_000_000n, p + 8);
  b.writeInt32LE(o.expo ?? -8, p + 16);
  b.writeBigInt64LE(BigInt(o.publishTime), p + 20);
  b.writeBigInt64LE(BigInt(o.prevPublishTime ?? o.publishTime - 1), p + 28);
  b.writeBigInt64LE(o.price ?? 5_600_000_000n, p + 36); // ema price
  b.writeBigUInt64LE(o.conf ?? 1_000_000n, p + 44); // ema conf
  b.writeBigUInt64LE(o.postedSlot ?? 1000n, p + 52);
  return b.subarray(0, o.truncateTo ?? PYTH_LEN);
}

export interface SendResult {
  ok: boolean;
  /** "RtError::Name (code)" / "<program> custom error 0x.. (name)" / raw error text. Empty if ok. */
  error: string;
  /** RT error name when the failing error is one of the program's own, else null. */
  rtError: string | null;
  logs: string[];
}

export interface Market {
  pm: PublicKey;
  record: PublicKey;
  evidence: PublicKey;
  marketId: bigint;
  rule: PriceRuleParams;
  rulesHash: Buffer;
  sourcesHash: Buffer;
  creator: Keypair;
}

export interface MarketOpts {
  idName: string;
  endOffset?: number; // end_ts = now + endOffset (default 600)
  windowSecs?: number;
  maxConfBps?: number;
  strike?: bigint;
  strikeExpo?: number;
  rulesHashOverride?: Buffer;
  sourcesHashOverride?: Buffer;
  endTsOverride?: number;
  feedId?: string;
}

export const DEFAULT_RULE = { feedId: SOL_USD_FEED_ID, feedName: "SOL/USD", strike: 5500n, strikeExpo: -2, windowSecs: 120, maxConfBps: 100 };

const u48 = (name: string) => sha256(`bench-market|${name}`).readUIntLE(0, 6);

export class Env {
  svm: LiteSVM;
  payer: Keypair;
  now: number;
  private pythCount = 0;

  constructor(label: string) {
    this.svm = new LiteSVM();
    for (const [file, f] of Object.entries(FIXTURES)) this.svm.addProgramFromFile(f.programId.toBase58() as never, path.join(FIXTURE_DIR, file));
    this.payer = kp(`payer|${label}`);
    this.svm.airdrop(this.payer.publicKey.toBase58() as never, 100_000_000_000n as never);
    this.setTime(T0);
    // Mock collateral mint, 6 decimals (any mint works for pm-AMM).
    const mint = Buffer.alloc(MintLayout.span);
    MintLayout.encode(
      { mintAuthorityOption: 0, mintAuthority: PublicKey.default, supply: 0n, decimals: 6, isInitialized: true, freezeAuthorityOption: 0, freezeAuthority: PublicKey.default },
      mint,
    );
    this.setRaw(COLLATERAL_MINT, TOKEN_PROGRAM_ID, mint, 1_461_600n);
    this.now = T0;
  }

  setTime(t: number) {
    const c = this.svm.getClock();
    this.svm.setClock(new Clock(c.slot + 1n, BigInt(t), c.epoch, c.leaderScheduleEpoch, BigInt(t)));
    this.now = t;
  }

  setRaw(addr: PublicKey, owner: PublicKey, data: Uint8Array, lamports?: bigint) {
    const l = lamports ?? this.svm.minimumBalanceForRentExemption(BigInt(data.length));
    this.svm.setAccount({ address: addr.toBase58(), data, executable: false, lamports: l, programAddress: owner.toBase58(), space: BigInt(data.length) } as never);
  }

  deleteAccount(addr: PublicKey) {
    this.svm.setAccount({ address: addr.toBase58(), data: new Uint8Array(0), executable: false, lamports: 0n, programAddress: SystemProgram.programId.toBase58(), space: 0n } as never);
  }

  getData(addr: PublicKey): Buffer | null {
    const a = this.svm.getAccount(addr.toBase58() as never) as { exists: boolean; data?: Uint8Array };
    return a.exists && a.data ? Buffer.from(a.data) : null;
  }

  /** Send a transaction (legacy format, fee payer = bench payer) and parse the outcome. */
  send(ixs: TransactionInstruction[], signers: Keypair[] = [], cu = 600_000): SendResult {
    this.svm.expireBlockhash();
    const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: cu }), ...ixs);
    tx.feePayer = this.payer.publicKey;
    tx.recentBlockhash = this.svm.latestBlockhash();
    tx.sign(this.payer, ...signers);
    const res = this.svm.sendTransaction(getTransactionDecoder().decode(tx.serialize()) as never) as unknown as {
      err?: () => unknown;
      logs?: () => string[];
      meta?: () => { logs: () => string[] };
    };
    if (typeof res.err !== "function") return { ok: true, error: "", rtError: null, logs: res.logs ? res.logs() : [] };
    const logs = res.meta!().logs();
    return { ok: false, ...describeFailure(logs, String(res.err())), logs };
  }

  /** Fabricate a Pyth update account at a fresh deterministic address. */
  pyth(o: PythOpts): PublicKey {
    const addr = kp(`pyth|${this.payer.publicKey.toBase58()}|${this.pythCount++}`).publicKey;
    this.putPyth(addr, o);
    return addr;
  }

  putPyth(addr: PublicKey, o: PythOpts) {
    this.setRaw(addr, o.owner ?? PYTH_RECEIVER_ID, pythData(o));
  }

  /** The real create_market flow: fund the authority PDA + its collateral ATA, then create_market. */
  createMarket(o: MarketOpts, swap: Partial<Record<string, PublicKey>> = {}): { market: Market; res: SendResult } {
    const marketId = BigInt(u48(`${this.payer.publicKey.toBase58()}|${o.idName}`));
    const pm = deriveMarketPda(PM_AMM_ID, marketId);
    const endTs = o.endTsOverride ?? this.now + (o.endOffset ?? 600);
    const rule: PriceRuleParams = {
      ...DEFAULT_RULE,
      feedId: o.feedId ?? DEFAULT_RULE.feedId,
      strike: o.strike ?? DEFAULT_RULE.strike,
      strikeExpo: o.strikeExpo ?? DEFAULT_RULE.strikeExpo,
      windowSecs: o.windowSecs ?? DEFAULT_RULE.windowSecs,
      maxConfBps: o.maxConfBps ?? DEFAULT_RULE.maxConfBps,
      endTs,
    };
    const rh = o.rulesHashOverride ?? rulesHash(rule, 2);
    const sh = o.sourcesHashOverride ?? sourcesHash(rule, 2);
    const authority = authorityPda();
    const pre = this.send([
      SystemProgram.transfer({ fromPubkey: this.payer.publicKey, toPubkey: authority, lamports: AUTHORITY_FUNDING }),
      createAssociatedTokenAccountIdempotentInstruction(this.payer.publicKey, getAssociatedTokenAddressSync(COLLATERAL_MINT, authority, true), authority, COLLATERAL_MINT),
    ]);
    if (!pre.ok) throw new Error(`authority setup failed: ${pre.error}`);
    const yesMint = deriveYesMint(PM_AMM_ID, pm);
    const noMint = deriveNoMint(PM_AMM_ID, pm);
    const ix = rtIx(
      "create_market",
      {
        market_id: new BN(marketId.toString()),
        end_ts: new BN(endTs),
        name: marketName(rule),
        initial_price_bps: 5000,
        rules_hash: [...rh],
        sources_hash: [...sh],
        feed_id: [...Buffer.from(rule.feedId, "hex")],
        strike: new BN(rule.strike.toString()),
        strike_expo: rule.strikeExpo,
        window_secs: rule.windowSecs,
        max_conf_bps: rule.maxConfBps,
      },
      {
        creator: this.payer.publicKey,
        record: recordPda(pm),
        evidence: evidencePda(pm),
        authority,
        pm_market: pm,
        collateral_mint: COLLATERAL_MINT,
        yes_mint: yesMint,
        no_mint: noMint,
        vault: deriveMarketVault(PM_AMM_ID, pm),
        yes_metadata: deriveMetadataPda(yesMint, METAPLEX_PROGRAM_ID),
        no_metadata: deriveMetadataPda(noMint, METAPLEX_PROGRAM_ID),
        token_metadata_program: METAPLEX_PROGRAM_ID,
        token_program: TOKEN_PROGRAM_ID,
        system_program: SystemProgram.programId,
        rent: SYSVAR_RENT_PUBKEY,
        pm_amm_program: PM_AMM_ID,
        ...swap,
      },
    );
    const res = this.send([ix]);
    return { market: { pm, record: recordPda(pm), evidence: evidencePda(pm), marketId, rule, rulesHash: rh, sourcesHash: sh, creator: this.payer }, res };
  }

  /** createMarket that must succeed. */
  market(o: MarketOpts): Market {
    const { market, res } = this.createMarket(o);
    if (!res.ok) throw new Error(`create_market failed: ${res.error}\n${res.logs.join("\n")}`);
    return market;
  }

  /** Simulate a legacy (pre-evidence-flow) market: delete the evidence PDA so only the record exists. */
  makeLegacy(m: Market) {
    this.deleteAccount(m.evidence);
  }

  submit(m: Market, priceUpdate: PublicKey, accounts: Partial<Record<string, PublicKey>> = {}) {
    return this.send([rtIx("submit_evidence", {}, { settler: this.payer.publicKey, record: m.record, evidence: m.evidence, price_update: priceUpdate, ...accounts } as never)]);
  }
  finalize(m: Market, accounts: Partial<Record<string, PublicKey>> = {}) {
    return this.send([rtIx("finalize", {}, { settler: this.payer.publicKey, record: m.record, evidence: m.evidence, pm_market: m.pm, authority: authorityPda(), ...accounts } as never)]);
  }
  resolve(m: Market, priceUpdate: PublicKey, accounts: Partial<Record<string, PublicKey>> = {}) {
    return this.send([
      rtIx("resolve", {}, { settler: this.payer.publicKey, record: m.record, pm_market: m.pm, authority: authorityPda(), price_update: priceUpdate, evidence: m.evidence, ...accounts } as never),
    ]);
  }
  voidMarket(m: Market, accounts: Partial<Record<string, PublicKey>> = {}) {
    return this.send([
      rtIx("void_market", {}, { settler: this.payer.publicKey, record: m.record, evidence: m.evidence, pm_market: m.pm, ...accounts } as never),
    ]);
  }
  tokenBalance(ata: PublicKey): bigint {
    const d = this.getData(ata);
    return d ? AccountLayout.decode(d).amount : 0n;
  }
  /** Mint mock collateral to the payer and deposit liquidity into pm-AMM. */
  depositLp(m: Market, amountMicro: bigint): SendResult {
    const lp = this.payer.publicKey;
    const lpCol = getAssociatedTokenAddressSync(COLLATERAL_MINT, lp);
    const tok = Buffer.alloc(AccountLayout.span);
    AccountLayout.encode(
      { mint: COLLATERAL_MINT, owner: lp, amount: amountMicro, delegateOption: 0, delegate: lp, state: 1, isNativeOption: 0, isNative: 0n, delegatedAmount: 0n, closeAuthorityOption: 0, closeAuthority: lp },
      tok,
    );
    this.setRaw(lpCol, TOKEN_PROGRAM_ID, tok);
    const ix = new TransactionInstruction({
      programId: PM_AMM_ID,
      keys: [
        { pubkey: lp, isSigner: true, isWritable: true },
        { pubkey: m.pm, isSigner: false, isWritable: true },
        { pubkey: COLLATERAL_MINT, isSigner: false, isWritable: false },
        { pubkey: deriveMarketVault(PM_AMM_ID, m.pm), isSigner: false, isWritable: true },
        { pubkey: lpCol, isSigner: false, isWritable: true },
        { pubkey: deriveLpPosition(PM_AMM_ID, m.pm, lp), isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: pmIxCoder.encode("deposit_liquidity", { amount: new BN(amountMicro.toString()) }),
    });
    return this.send([ix]);
  }
  /** Claim LP residuals after void_market (which already called accrue) and redeem matched YES+NO pairs back to collateral. */
  reclaimVoidedLp(m: Market): { ok: boolean; returnedMicro: bigint; remainingYes: bigint; remainingNo: bigint; error: string } {
    const lp = this.payer.publicKey;
    const yesMint = deriveYesMint(PM_AMM_ID, m.pm);
    const noMint = deriveNoMint(PM_AMM_ID, m.pm);
    const lpYes = getAssociatedTokenAddressSync(yesMint, lp);
    const lpNo = getAssociatedTokenAddressSync(noMint, lp);
    const lpCol = getAssociatedTokenAddressSync(COLLATERAL_MINT, lp);
    const atas = this.send([
      createAssociatedTokenAccountIdempotentInstruction(lp, lpYes, lp, yesMint),
      createAssociatedTokenAccountIdempotentInstruction(lp, lpNo, lp, noMint),
    ]);
    if (!atas.ok) return { ok: false, returnedMicro: 0n, remainingYes: 0n, remainingNo: 0n, error: atas.error };
    const claim = this.send([
      new TransactionInstruction({
        programId: PM_AMM_ID,
        keys: [
          { pubkey: lp, isSigner: true, isWritable: false },
          { pubkey: m.pm, isSigner: false, isWritable: true },
          { pubkey: yesMint, isSigner: false, isWritable: true },
          { pubkey: noMint, isSigner: false, isWritable: true },
          { pubkey: deriveLpPosition(PM_AMM_ID, m.pm, lp), isSigner: false, isWritable: true },
          { pubkey: lpYes, isSigner: false, isWritable: true },
          { pubkey: lpNo, isSigner: false, isWritable: true },
          { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        ],
        data: pmIxCoder.encode("claim_lp_residuals", {}),
      }),
    ]);
    if (!claim.ok) return { ok: false, returnedMicro: 0n, remainingYes: 0n, remainingNo: 0n, error: claim.error };
    const yesBal = this.tokenBalance(lpYes);
    const noBal = this.tokenBalance(lpNo);
    const pairs = yesBal < noBal ? yesBal : noBal;
    const beforeCol = this.tokenBalance(lpCol);
    if (pairs > 0n) {
      const redeem = this.send([
        new TransactionInstruction({
          programId: PM_AMM_ID,
          keys: [
            { pubkey: lp, isSigner: true, isWritable: true },
            { pubkey: m.pm, isSigner: false, isWritable: false },
            { pubkey: COLLATERAL_MINT, isSigner: false, isWritable: false },
            { pubkey: yesMint, isSigner: false, isWritable: true },
            { pubkey: noMint, isSigner: false, isWritable: true },
            { pubkey: deriveMarketVault(PM_AMM_ID, m.pm), isSigner: false, isWritable: true },
            { pubkey: lpYes, isSigner: false, isWritable: true },
            { pubkey: lpNo, isSigner: false, isWritable: true },
            { pubkey: lpCol, isSigner: false, isWritable: true },
            { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
          ],
          data: pmIxCoder.encode("redeem_pair", { amount: new BN(pairs.toString()) }),
        }),
      ]);
      if (!redeem.ok) return { ok: false, returnedMicro: 0n, remainingYes: yesBal, remainingNo: noBal, error: redeem.error };
    }
    return { ok: true, returnedMicro: this.tokenBalance(lpCol) - beforeCol, remainingYes: this.tokenBalance(lpYes), remainingNo: this.tokenBalance(lpNo), error: "" };
  }

  record(m: Market): RecordView {
    const d = this.getData(m.record);
    if (!d) throw new Error("record account missing");
    return acctCoder.decode("Record", d) as RecordView;
  }
  evidenceAcct(m: Market): EvidenceView | null {
    const d = this.getData(m.evidence);
    return d && d.length ? (acctCoder.decode("Evidence", d) as EvidenceView) : null;
  }
  /** pm-AMM Market: resolved flag (offset 312) and winning side (313: 0 none, 1 YES, 2 NO); layout per pm-AMM state.rs. */
  pmState(m: Market): { resolved: boolean; winningSide: number } {
    const d = this.getData(m.pm);
    if (!d) throw new Error("pm market missing");
    return { resolved: d[PM_RESOLVED] === 1, winningSide: d[PM_WINNING] };
  }
  /** Overwrite pm-AMM resolved/winning bytes directly (simulates a state the program cannot produce). */
  corruptPm(m: Market, winning: number) {
    const d = this.getData(m.pm)!;
    d[PM_RESOLVED] = 1;
    d[PM_WINNING] = winning;
    this.setRaw(m.pm, PM_AMM_ID, d);
  }
  /** Overwrite the record's settlement price and publish time (a state the program cannot produce). */
  corruptRecordSettlement(m: Market, price: bigint, publishTime: number) {
    const d = this.getData(m.record)!;
    d.writeBigInt64LE(price, RECORD_OUTCOME + 1);
    d.writeBigInt64LE(BigInt(publishTime), RECORD_OUTCOME + 21);
    this.setRaw(m.record, RT_PROGRAM_ID, d);
  }
  /** Overwrite the record's outcome byte (a state the program cannot produce). */
  corruptRecordOutcome(m: Market, outcome: number) {
    const d = this.getData(m.record)!;
    d[RECORD_OUTCOME] = outcome;
    this.setRaw(m.record, RT_PROGRAM_ID, d);
  }
}

// pm-AMM Market layout (after 8-byte disc): authority 32, market_id 8, 4 pubkeys, start_ts, end_ts, l_zero/reserves 3x16,
// last_accrual 8, cum 2x16, distributed 2x8, total_lp_shares 16, resolved 1, winning_side 1.
const PM_RESOLVED = 8 + 32 + 8 + 128 + 16 + 48 + 8 + 32 + 16 + 16;
const PM_WINNING = PM_RESOLVED + 1;
// Record: disc 8, creator 32, pm_market 32, market_id 8, 3x32 hashes/feed, strike 8, expo 4, end_ts 8, window 4, conf 2, committed_ts 8, committed_slot 8, outcome 1.
const RECORD_OUTCOME = 8 + 32 + 32 + 8 + 96 + 8 + 4 + 8 + 4 + 2 + 8 + 8;

export interface RecordView {
  creator: PublicKey;
  pm_market: PublicKey;
  rules_hash: number[];
  sources_hash: number[];
  feed_id: number[];
  strike: BN;
  strike_expo: number;
  end_ts: BN;
  window_secs: number;
  max_conf_bps: number;
  outcome: number;
  settle_price: BN;
  settle_conf: BN;
  settle_expo: number;
  settle_publish_time: BN;
}
export interface EvidenceView {
  best_publish_time: BN;
  price: BN;
  conf: BN;
  expo: number;
  yes: boolean;
  submissions: number;
}

export const decodeAcct = (name: string, data: Buffer) => acctCoder.decode(name, data);

/** Which program emitted each log line, from the invoke/success/failed lines. */
function describeFailure(logs: string[], errText: string): { error: string; rtError: string | null } {
  const stack: string[] = [];
  let anchor: { program: string; name: string; code: number } | null = null;
  let panic: string | null = null;
  let alreadyInUse = false;
  let lastFail: string | null = null;
  for (const l of logs) {
    const inv = l.match(/^Program (\S+) invoke \[\d+\]/);
    if (inv) stack.push(inv[1]);
    const am = l.match(/AnchorError .*Error Code: (\w+)\. Error Number: (\d+)/);
    if (am && !anchor) anchor = { program: stack[stack.length - 1] ?? "?", name: am[1], code: Number(am[2]) };
    if (/Panicked/i.test(l)) panic = l.match(/(\w+\.rs) at (\d+):/)?.slice(1, 3).join(":") ?? "unknown";
    if (/already in use/.test(l)) alreadyInUse = true;
    if (/^Program \S+ (success|failed)/.test(l)) {
      if (/failed:/.test(l)) lastFail = l.match(/failed: (.*)$/)?.[1] ?? null;
      stack.pop();
    }
  }
  if (anchor) {
    if (anchor.program === RT_PROGRAM_ID.toBase58()) return { error: `${anchor.name} (${anchor.code})`, rtError: RT_ERRORS[anchor.code] === anchor.name ? anchor.name : null };
    return { error: `${anchor.program === PM_AMM_ID.toBase58() ? "pm-AMM" : anchor.program} ${anchor.name} (${anchor.code})`, rtError: null };
  }
  if (panic) return { error: `program panic at ${panic} (arithmetic overflow, overflow-checks on)`, rtError: null };
  if (alreadyInUse) return { error: "system program: account already in use", rtError: null };
  return { error: lastFail ?? errText, rtError: null };
}
