import { AnchorProvider } from "@anchor-lang/core";
import { Connection, PublicKey } from "@solana/web3.js";
import { listMarkets, programInstructions, readUpgradeAuthority, type RtMarket } from "../../src/read";
import type { ReceiptContext } from "../../src/receipt";
import { computeStats } from "../../src/stats";
import { BUILDER, KEEPERS, RPC } from "./config";
import { nowSecs } from "./dom";
import type { WalletLike } from "./wallet";

export const conn = new Connection(RPC, "confirmed");

export const wallet: { current: WalletLike | null; listeners: (() => void)[]; pageListeners: (() => void)[] } = { current: null, listeners: [], pageListeners: [] };
export function setWallet(w: WalletLike | null) {
  wallet.current = w;
  wallet.listeners.forEach((f) => f());
  wallet.pageListeners.forEach((f) => f());
}
export function onPageWalletChange(fn: () => void) { wallet.pageListeners.push(fn); }
export function clearPageWalletListeners() { wallet.pageListeners.length = 0; }

const dummy = { publicKey: PublicKey.default, signTransaction: async <T>(t: T) => t, signAllTransactions: async <T>(t: T[]) => t };
export const readProvider = () => new AnchorProvider(conn, dummy as never, { commitment: "confirmed" });
export const walletProvider = (w: WalletLike) => new AnchorProvider(conn, w as never, { commitment: "confirmed", preflightCommitment: "confirmed" });

let cache: { at: number; markets: RtMarket[]; upgrade: string | null } | null = null;
export async function chainSnapshot(force = false) {
  if (!force && cache && Date.now() - cache.at < 12_000) return cache;
  const [markets, up] = await Promise.all([listMarkets(conn), readUpgradeAuthority(conn)]);
  cache = { at: Date.now(), markets, upgrade: up.authority ? up.authority.toBase58() : null };
  return cache;
}
export const receiptContext = (upgrade: string | null): ReceiptContext => ({ now: nowSecs(), upgradeAuthority: upgrade, keepers: KEEPERS, builder: BUILDER, instructions: programInstructions() });
export async function liveStats(force = false) {
  const snap = await chainSnapshot(force);
  return { snap, ...computeStats(snap.markets, receiptContext(snap.upgrade)) };
}
