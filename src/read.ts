/**
 * Read-only access to the chain, shared by the CLI and the browser (web3.js and the Anchor coder only; no Node imports, no wallet).
 */
import { AnchorProvider, BorshAccountsCoder, Program, type Idl } from "@anchor-lang/core";
import { Connection, PublicKey } from "@solana/web3.js";
import rtIdl from "./idl/resolution_trust.json";
import pmIdl from "./idl/pm_amm.json";
import { PM_AMM_ID, RT_PROGRAM_ID } from "./constants";
import { evidencePda, recordPda } from "./pdas";
import type { EvidenceAccount, RecordAccount } from "./tx";

export interface PmMarketInfo {
  authority: PublicKey;
  endTs: number;
  resolved: boolean;
  /** 0 unresolved, 1 YES, 2 NO */
  winningSide: number;
  initialPriceBps: number;
  name: string;
  /** raw decoded account, for price maths in the app */
  raw: Record<string, unknown>;
}

export interface RtMarket {
  pmMarket: PublicKey;
  record: RecordAccount;
  /** null for legacy markets (created before the evidence flow) */
  evidence: EvidenceAccount | null;
  pm: PmMarketInfo | null;
}

const readOnlyWallet = { publicKey: PublicKey.default, signTransaction: async <T>(t: T) => t, signAllTransactions: async <T>(t: T[]) => t };
export const readOnlyProgram = (conn: Connection) =>
  new Program(rtIdl as Idl, new AnchorProvider(conn, readOnlyWallet as never, { commitment: "confirmed" }));

const pmCoder = new BorshAccountsCoder(pmIdl as Idl);

function decodePm(data: Buffer): PmMarketInfo {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const m: any = pmCoder.decode("Market", data);
  // the raw coder keeps the IDL's snake_case names; accept either spelling
  const f = (camel: string, snake: string) => (m[camel] !== undefined ? m[camel] : m[snake]);
  const nameBytes: number[] = Array.from(f("name", "name") as ArrayLike<number>);
  const end = nameBytes.indexOf(0);
  return {
    authority: f("authority", "authority") as PublicKey,
    endTs: Number(f("endTs", "end_ts").toString()),
    resolved: Boolean(f("resolved", "resolved")),
    winningSide: Number(f("winningSide", "winning_side")),
    initialPriceBps: Number(f("initialPriceBps", "initial_price_bps")),
    name: Buffer.from(nameBytes.slice(0, end < 0 ? nameBytes.length : end)).toString("utf8"),
    raw: m,
  };
}

async function multi(conn: Connection, keys: PublicKey[]) {
  const out: (Awaited<ReturnType<Connection["getAccountInfo"]>>)[] = [];
  for (let i = 0; i < keys.length; i += 100) out.push(...(await conn.getMultipleAccountsInfo(keys.slice(i, i + 100), "confirmed")));
  return out;
}

/** Every Resolution Trust market, with its evidence account and its pm-AMM market, in a handful of RPC calls. */
export async function listMarkets(conn: Connection): Promise<RtMarket[]> {
  const program = readOnlyProgram(conn);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const records: { account: any }[] = await (program.account as any).record.all();
  const pms = records.map((r) => r.account.pmMarket as PublicKey);
  const evKeys = pms.map(evidencePda);
  const [evInfos, pmInfos] = await Promise.all([multi(conn, evKeys), multi(conn, pms)]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const evCoder: any = (program.account as any).evidence;
  return records.map((r, i) => ({
    pmMarket: pms[i],
    record: r.account as RecordAccount,
    evidence: evInfos[i] && evInfos[i]!.owner.equals(RT_PROGRAM_ID) ? (evCoder.coder.accounts.decode("evidence", evInfos[i]!.data) as EvidenceAccount) : null,
    pm: pmInfos[i] && pmInfos[i]!.owner.equals(PM_AMM_ID) ? decodePm(pmInfos[i]!.data as Buffer) : null,
  }));
}

/** Read one Resolution Trust market (record, evidence, pm-AMM) in a single batched RPC call. */
export async function readMarket(conn: Connection, pmMarket: PublicKey): Promise<RtMarket | null> {
  const program = readOnlyProgram(conn);
  const [recInfo, evInfo, pmInfo] = await conn.getMultipleAccountsInfo(
    [recordPda(pmMarket), evidencePda(pmMarket), pmMarket],
    "confirmed",
  );
  if (!recInfo || !recInfo.owner.equals(RT_PROGRAM_ID)) return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const coder: any = program.coder.accounts;
  const record = coder.decode("record", recInfo.data) as RecordAccount;
  const evidence =
    evInfo && evInfo.owner.equals(RT_PROGRAM_ID)
      ? (coder.decode("evidence", evInfo.data) as EvidenceAccount)
      : null;
  const pm = pmInfo && pmInfo.owner.equals(PM_AMM_ID) ? decodePm(pmInfo.data as Buffer) : null;
  return { pmMarket, record, evidence, pm };
}

/** Upgrade authority of the program (BPF Loader Upgradeable ProgramData layout), or null if it is frozen. */
export async function readUpgradeAuthority(conn: Connection): Promise<{ authority: PublicKey | null; deploySlot: number }> {
  const programAcc = await conn.getAccountInfo(RT_PROGRAM_ID, "confirmed");
  if (!programAcc) throw new Error("program account not found");
  const programData = new PublicKey(programAcc.data.subarray(4, 36));
  const d = await conn.getAccountInfo(programData, "confirmed");
  if (!d) throw new Error("program data account not found");
  const slot = Number(d.data.readBigUInt64LE(4));
  const hasAuthority = d.data[12] === 1;
  return { authority: hasAuthority ? new PublicKey(d.data.subarray(13, 45)) : null, deploySlot: slot };
}

/** Names of the program's instructions, from the IDL it was built with. */
export const programInstructions = (): string[] => (rtIdl as { instructions: { name: string }[] }).instructions.map((i) => i.name);
