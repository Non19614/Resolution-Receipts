import { PublicKey } from "@solana/web3.js";
import os from "node:os";
import path from "node:path";

export const RPC_URL = process.env.RT_RPC_URL ?? "https://api.devnet.solana.com";
export const WALLET_PATH = process.env.RT_WALLET ?? path.join(os.homedir(), ".config/solana/id.json");

/** Resolution Trust program (this repo, devnet). */
export const RT_PROGRAM_ID = new PublicKey("GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP");
/** PREDICT pm-AMM program and its devnet mock USDC (see pm-amm HACKATHON.md). */
export const PM_AMM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
export const MUSDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
export const PM_AMM_FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";

/** Pyth receiver and the devnet SOL/USD push-feed account (shard 0). */
export const PYTH_RECEIVER_ID = new PublicKey("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
export const SOL_USD_PUSH = new PublicKey("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE");
export const SOL_USD_FEED_ID = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

/** Wallet that published this repo's score anchors; `verify` falls back to it. */
export const PUBLISHED_ANCHORER = new PublicKey("GM432sJmbdsrr4nDFKtPVQeoE7Xss6vXLKmS4hz2iYGM");

export const JUPITER_PREDICTION_API = "https://api.jup.ag/prediction/v1";

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAccount = (a: PublicKey | string) =>
  `https://explorer.solana.com/address/${a.toString()}?cluster=devnet`;
