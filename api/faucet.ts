/**
 * GET  /api/faucet  — Public read-only status (balance, daily quota, kill-switch state).
 * POST /api/faucet  — Devnet SOL + mUSDC faucet (app-origin CORS only, Upstash KV rate limits,
 *                     devnet genesis check, simulate-before-send, confirm-after-send, rollback on failure).
 *                     Also supports authenticated admin actions via Authorization: Bearer <RT_FAUCET_ADMIN_TOKEN>.
 *
 * Production-only secret policy: preview deployments remain disabled unless RT_FAUCET_ALLOW_PREVIEW=true
 * with a separate throwaway key. Never logs or prints secrets.
 */
import { Connection, Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { MUSDC_MINT } from "../src/constants";
import {
  APP_ORIGIN,
  FORBIDDEN_FAUCET_PUBKEYS,
  UpstashRestKv,
  handleFaucetRequest,
  type FaucetChainClient,
  type FaucetConfig,
} from "../src/faucet";

let cachedGenesisHash: string | null = null;
let cachedGenesisRpc: string | null = null;

function loadFaucetKeypair(): Keypair | null {
  const raw = process.env.RT_FAUCET_KEY_JSON;
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 64) return null;
    return Keypair.fromSecretKey(Uint8Array.from(parsed));
  } catch {
    return null;
  }
}

function buildChainClient(kp: Keypair, rpcUrl: string): FaucetChainClient {
  const conn = new Connection(rpcUrl, "confirmed");
  const faucetPubkey = kp.publicKey.toBase58();
  const faucetMusdcAta = getAssociatedTokenAddressSync(MUSDC_MINT, kp.publicKey);

  return {
    faucetPubkey,
    async getGenesisHash(): Promise<string> {
      if (cachedGenesisHash && cachedGenesisRpc === rpcUrl) return cachedGenesisHash;
      const h = await conn.getGenesisHash();
      cachedGenesisHash = h;
      cachedGenesisRpc = rpcUrl;
      return h;
    },
    async getFaucetBalances(): Promise<{ solLamports: number; musdcBase: bigint }> {
      const [solLamports, musdcBase] = await Promise.all([
        conn.getBalance(kp.publicKey, "confirmed"),
        getAccount(conn, faucetMusdcAta, "confirmed")
          .then((a) => a.amount)
          .catch(() => 0n),
      ]);
      return { solLamports, musdcBase };
    },
    async getRecipientBalances(recipient: string): Promise<{ solLamports: number; musdcBase: bigint; hasMusdcAta: boolean }> {
      const pk = new PublicKey(recipient);
      const ata = getAssociatedTokenAddressSync(MUSDC_MINT, pk);
      const [solLamports, ataInfo] = await Promise.all([
        conn.getBalance(pk, "confirmed"),
        getAccount(conn, ata, "confirmed")
          .then((a) => ({ amount: a.amount, exists: true }))
          .catch(() => ({ amount: 0n, exists: false })),
      ]);
      return { solLamports, musdcBase: ataInfo.amount, hasMusdcAta: ataInfo.exists };
    },
    async sendGrant({ recipient, sendSolLamports, sendMusdcBase, createAta }) {
      if (FORBIDDEN_FAUCET_PUBKEYS.has(faucetPubkey)) {
        throw new Error("Refused forbidden faucet signer");
      }
      const recipientPk = new PublicKey(recipient);
      const recipientAta = getAssociatedTokenAddressSync(MUSDC_MINT, recipientPk);
      const tx = new Transaction();
      if (sendSolLamports > 0) {
        tx.add(
          SystemProgram.transfer({
            fromPubkey: kp.publicKey,
            toPubkey: recipientPk,
            lamports: sendSolLamports,
          }),
        );
      }
      if (sendMusdcBase > 0n) {
        if (createAta) {
          tx.add(createAssociatedTokenAccountIdempotentInstruction(kp.publicKey, recipientAta, recipientPk, MUSDC_MINT));
        }
        tx.add(createTransferInstruction(faucetMusdcAta, recipientAta, kp.publicKey, sendMusdcBase));
      }
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      tx.feePayer = kp.publicKey;
      tx.recentBlockhash = blockhash;
      tx.sign(kp);

      // 1. Simulate before sending
      const sim = await conn.simulateTransaction(tx);
      if (sim.value.err !== null) {
        throw new Error("Simulation failed");
      }

      // 2. Send
      const signature = await conn.sendRawTransaction(tx.serialize(), {
        skipPreflight: false,
        preflightCommitment: "confirmed",
      });

      // 3. Confirm
      const conf = await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
      if (conf.value.err !== null) {
        throw new Error("Confirmation failed");
      }
      return { signature };
    },
  };
}

interface VercelReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface VercelRes {
  status(code: number): VercelRes;
  setHeader(k: string, v: string): void;
  json(body: unknown): void;
  end(): void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  const rpcUrl = (process.env.RT_FAUCET_RPC_URL ?? "https://api.devnet.solana.com").trim();
  const kvUrl = (process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL ?? "").trim();
  const kvToken = (process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN ?? "").trim();
  const kv = kvUrl && kvToken ? new UpstashRestKv(kvUrl, kvToken) : null;

  const kp = loadFaucetKeypair();
  const chain = kp ? buildChainClient(kp, rpcUrl) : null;

  const config: FaucetConfig = {
    envEnabled: process.env.RT_FAUCET_ENABLED === "true",
    vercelEnv: process.env.VERCEL_ENV,
    allowPreview: process.env.RT_FAUCET_ALLOW_PREVIEW === "true",
    allowedOrigin: (process.env.RT_FAUCET_ALLOWED_ORIGIN ?? APP_ORIGIN).trim(),
    ipSalt: (process.env.RT_FAUCET_IP_SALT ?? "").trim(),
    adminToken: (process.env.RT_FAUCET_ADMIN_TOKEN ?? "").trim() || undefined,
  };

  let parsedBody = req.body;
  if (typeof parsedBody === "string" && parsedBody.trim()) {
    try {
      parsedBody = JSON.parse(parsedBody);
    } catch {
      parsedBody = null;
    }
  }

  const out = await handleFaucetRequest(
    {
      method: req.method ?? "GET",
      headers: req.headers ?? {},
      body: parsedBody,
    },
    { config, kv, chain },
  );

  for (const [k, v] of Object.entries(out.headers)) {
    res.setHeader(k, v);
  }
  if (out.status === 204) {
    res.status(204).end();
    return;
  }
  res.status(out.status).json(out.body);
}
