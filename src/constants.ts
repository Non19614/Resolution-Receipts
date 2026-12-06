/** Constants safe to import in both Node and the browser (no Node built-ins, no process.env). */
import { PublicKey } from "@solana/web3.js";

export const RT_PROGRAM_ID = new PublicKey("GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP");
export const PM_AMM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
export const PYTH_RECEIVER_ID = new PublicKey("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
export const MUSDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
export const PM_AMM_FAUCET = "https://pm-amm-devnet.vercel.app/api/faucet";
export const JUPITER_PREDICTION_API = "https://api.jup.ag/prediction/v1";

export interface PythFeedInfo {
  id: string;
  name: string;
  label: string;
  pushAccount: PublicKey;
  /** Default strike exponent (e.g. -2 for cents, -4 for sub-dollar tokens). */
  strikeExpo: number;
  /** Default settlement window in seconds. */
  defaultWindowSecs: number;
}

/**
 * Pyth devnet push feeds (shard 0 PDAs of pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT).
 * SOL/USD, BTC/USD, and ETH/USD push every ~30-90s on devnet; XAU/USD, JUP/USD, and PYTH/USD
 * update more slowly (~30-45 min). The /create page reads live publish_time age before signing.
 */
export const PYTH_FEEDS: readonly PythFeedInfo[] = [
  {
    id: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
    name: "SOL/USD",
    label: "SOL/USD",
    pushAccount: new PublicKey("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE"),
    strikeExpo: -2,
    defaultWindowSecs: 300,
  },
  {
    id: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
    name: "BTC/USD",
    label: "BTC/USD",
    pushAccount: new PublicKey("4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo"),
    strikeExpo: -2,
    defaultWindowSecs: 300,
  },
  {
    id: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace",
    name: "ETH/USD",
    label: "ETH/USD",
    pushAccount: new PublicKey("42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC"),
    strikeExpo: -2,
    defaultWindowSecs: 300,
  },
  {
    id: "765d2ba906dbc32ca17cc11f5310a89e9ee1f6420508c63861f2f8ba4ee34bb2",
    name: "XAU/USD",
    label: "XAU/USD (Gold)",
    pushAccount: new PublicKey("2uPQGpm8X4ZkxMHxrAW1QuhXcse1AHEgPih6Xp9NuEWW"),
    strikeExpo: -2,
    defaultWindowSecs: 3600,
  },
  {
    id: "0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996",
    name: "JUP/USD",
    label: "JUP/USD",
    pushAccount: new PublicKey("7dbob1psH1iZBS7qPsm3Kwbf5DzSXK8Jyg31CTgTnxH5"),
    strikeExpo: -4,
    defaultWindowSecs: 3600,
  },
  {
    id: "0bbf28e9a841a1cc788f6a361b17ca072d0ea3098a1e5df1c3922d06719579ff",
    name: "PYTH/USD",
    label: "PYTH/USD",
    pushAccount: new PublicKey("8vjchtMuJNY4oFQdTi8yCe6mhCaNBFaUbktT482TpLPS"),
    strikeExpo: -4,
    defaultWindowSecs: 3600,
  },
];

export const feedById = (feedId: string): PythFeedInfo | undefined =>
  PYTH_FEEDS.find((f) => f.id === feedId.toLowerCase().replace(/^0x/, ""));

export const feedByName = (name: string): PythFeedInfo | undefined =>
  PYTH_FEEDS.find((f) => f.name.toLowerCase() === name.toLowerCase());

export const SOL_USD_FEED_ID = PYTH_FEEDS[0].id;
export const SOL_USD_PUSH = PYTH_FEEDS[0].pushAccount;
export const BTC_USD_PUSH = PYTH_FEEDS[1].pushAccount;
export const PUBLISHED_ANCHORER = new PublicKey("GM432sJmbdsrr4nDFKtPVQeoE7Xss6vXLKmS4hz2iYGM");

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAccount = (a: PublicKey | string) =>
  `https://explorer.solana.com/address/${a.toString()}?cluster=devnet`;
