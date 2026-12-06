import fs from "node:fs";
import { Connection, Keypair } from "@solana/web3.js";
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { RPC_URL, WALLET_PATH } from "./config";

export * from "./tx";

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
