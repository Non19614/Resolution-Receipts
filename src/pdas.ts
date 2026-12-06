/** Program-derived addresses of the Resolution Trust program. Pure (web3.js only), so the CLI and the browser share them. */
import { PublicKey } from "@solana/web3.js";
import { RT_PROGRAM_ID } from "./constants";
import { sha256 } from "./hash";

export const authorityPda = () => PublicKey.findProgramAddressSync([Buffer.from("authority")], RT_PROGRAM_ID)[0];
export const recordPda = (pmMarket: PublicKey) => PublicKey.findProgramAddressSync([Buffer.from("record"), pmMarket.toBuffer()], RT_PROGRAM_ID)[0];
export const evidencePda = (pmMarket: PublicKey) => PublicKey.findProgramAddressSync([Buffer.from("evidence"), pmMarket.toBuffer()], RT_PROGRAM_ID)[0];
export const scorePda = (anchorer: PublicKey, subject: string) =>
  PublicKey.findProgramAddressSync([Buffer.from("score"), anchorer.toBuffer(), sha256(subject)], RT_PROGRAM_ID)[0];
