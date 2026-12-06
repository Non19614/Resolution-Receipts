import os from "node:os";
import path from "node:path";

export * from "./constants";

export const RPC_URL = process.env.RT_RPC_URL ?? "https://api.devnet.solana.com";
export const WALLET_PATH = process.env.RT_WALLET ?? path.join(os.homedir(), ".config/solana/id.json");
