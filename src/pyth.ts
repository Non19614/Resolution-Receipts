import { Connection, PublicKey } from "@solana/web3.js";
import { PYTH_RECEIVER_ID } from "./constants";

const DISC = Buffer.from([34, 241, 35, 99, 157, 126, 244, 205]);

export interface PythPrice {
  feedId: string;
  price: bigint;
  conf: bigint;
  expo: number;
  publishTime: number;
  postedSlot: bigint;
}

/** TypeScript mirror of `rule::decode_price_update` in the program. */
export function decodePriceUpdate(data: Buffer): PythPrice {
  if (data.length < 41 || !data.subarray(0, 8).equals(DISC)) throw new Error("not a PriceUpdateV2 account");
  if (data[40] !== 1) throw new Error("Pyth update is not fully verified");
  const o = 41;
  const p = o + 32;
  return {
    feedId: data.subarray(o, o + 32).toString("hex"),
    price: data.readBigInt64LE(p),
    conf: data.readBigUInt64LE(p + 8),
    expo: data.readInt32LE(p + 16),
    publishTime: Number(data.readBigInt64LE(p + 20)),
    postedSlot: data.readBigUInt64LE(p + 52),
  };
}

export async function readPythAccount(conn: Connection, account: PublicKey): Promise<PythPrice> {
  const info = await conn.getAccountInfo(account, "confirmed");
  if (!info) throw new Error(`Pyth account ${account.toBase58()} not found`);
  if (!info.owner.equals(PYTH_RECEIVER_ID)) throw new Error("account is not owned by the Pyth receiver");
  return decodePriceUpdate(info.data);
}

export const formatPrice = (price: bigint, expo: number) => (Number(price) * 10 ** expo).toFixed(Math.max(0, -expo > 4 ? 4 : -expo));
