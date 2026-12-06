/**
 * Wallets. Solflare is reached through the Wallet Standard (Solflare registers itself there), so no vendor SDK is bundled.
 * A throwaway devnet wallet (a key kept in this browser's localStorage) exists for people without an extension and for testing;
 * it is labelled as such everywhere and holds no real value.
 */
import { getWallets } from "@wallet-standard/app";
import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";

export interface WalletLike {
  publicKey: PublicKey;
  label: string;
  kind: "solflare" | "throwaway";
  signTransaction<T extends Transaction>(tx: T): Promise<T>;
  signAllTransactions<T extends Transaction>(txs: T[]): Promise<T[]>;
  disconnect?: () => Promise<void>;
}

const CHAIN = "solana:devnet";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type StdWallet = any;

export const findSolflare = (): StdWallet | undefined => getWallets().get().find((w: StdWallet) => /solflare/i.test(w.name) && "standard:connect" in w.features && "solana:signTransaction" in w.features);

export async function connectSolflare(): Promise<WalletLike> {
  const w = findSolflare();
  if (!w) throw new Error("Solflare was not found in this browser. Install the Solflare extension (solflare.com), or use a throwaway devnet wallet.");
  const { accounts } = await w.features["standard:connect"].connect();
  const account = accounts[0] ?? w.accounts[0];
  if (!account) throw new Error("Solflare did not return an account.");
  const sign = async <T extends Transaction>(tx: T): Promise<T> => {
    const bytes = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
    const [out] = await w.features["solana:signTransaction"].signTransaction({ account, transaction: new Uint8Array(bytes), chain: CHAIN });
    return Transaction.from(out.signedTransaction) as T;
  };
  return {
    publicKey: new PublicKey(account.address), label: "Solflare", kind: "solflare",
    signTransaction: sign,
    signAllTransactions: async (txs) => Promise.all(txs.map(sign)),
    disconnect: async () => { try { await w.features["standard:disconnect"]?.disconnect(); } catch { /* ignore */ } },
  };
}

const KEY = "rt-throwaway-key";
export function throwawayWallet(): WalletLike {
  let secret = localStorage.getItem(KEY);
  if (!secret) { secret = JSON.stringify(Array.from(Keypair.generate().secretKey)); localStorage.setItem(KEY, secret); }
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));
  return {
    publicKey: kp.publicKey, label: "Throwaway devnet wallet", kind: "throwaway",
    signTransaction: async (tx) => { tx.partialSign(kp); return tx; },
    signAllTransactions: async (txs) => { txs.forEach((t) => t.partialSign(kp)); return txs; },
    disconnect: async () => { localStorage.removeItem(KEY); },
  };
}

export async function airdrop(conn: Connection, to: PublicKey, sol = 1) {
  const sig = await conn.requestAirdrop(to, sol * 1e9);
  await conn.confirmTransaction(sig, "confirmed");
  return sig;
}
