/**
 * GET /api/receipt/<market>  (also accepts /api/receipt?market=<market>)
 *
 * Reads the market's Record, Evidence, pm-AMM Market, and ProgramData directly from
 * Solana devnet and returns the recomputed Resolution Receipt checks as JSON.
 * Read-only, keyless, CORS-enabled for embedding.
 */
import { Connection, PublicKey } from "@solana/web3.js";
import keepersConfig from "../config/keepers.json";
import { RT_PROGRAM_ID } from "../src/constants";
import { programInstructions, readMarket, readUpgradeAuthority, type RtMarket } from "../src/read";
import { buildReceipt, type Receipt } from "../src/receipt";

const ORIGIN = "https://resolution-trust.vercel.app";
const DEFAULT_RPC = process.env.RT_RPC_URL ?? "https://api.devnet.solana.com";
const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export interface ReceiptApiResponse {
  schema: "resolution-receipt/v1";
  cluster: "devnet";
  programId: string;
  upgradeAuthority: string | null;
  recomputedAt: number;
  verified: boolean;
  market: string;
  name: string;
  question: string;
  flow: Receipt["flow"];
  phase: Receipt["phase"];
  phaseText: string;
  rule: {
    feedId: string;
    feedName: string;
    strike: string;
    strikeExpo: number;
    endTs: number;
    windowSecs: number;
    maxConfBps: number;
  };
  settled: Receipt["settled"];
  voided: Receipt["voided"];
  checks: Receipt["checks"];
  failing: string[];
  facts: Receipt["facts"];
  urls: {
    market: string;
    receipt: string;
    api: string;
  };
  trustNote: string;
}

export interface ReceiptHandlerDeps {
  readMarket: (pmMarket: PublicKey) => Promise<RtMarket | null>;
  readUpgradeAuthority: () => Promise<{ authority: PublicKey | null; deploySlot: number }>;
  nowSecs?: () => number;
}

function defaultDeps(rpc = DEFAULT_RPC): ReceiptHandlerDeps {
  const conn = new Connection(rpc, "confirmed");
  return {
    readMarket: (pmMarket) => readMarket(conn, pmMarket),
    readUpgradeAuthority: () => readUpgradeAuthority(conn),
    nowSecs: () => Math.floor(Date.now() / 1000),
  };
}

export function formatReceiptResponse(
  receipt: Receipt,
  upgradeAuthority: string | null,
  recomputedAt: number,
): ReceiptApiResponse {
  return {
    schema: "resolution-receipt/v1",
    cluster: "devnet",
    programId: RT_PROGRAM_ID.toBase58(),
    upgradeAuthority,
    recomputedAt,
    verified: receipt.failing.length === 0,
    market: receipt.market,
    name: receipt.name,
    question: receipt.question,
    flow: receipt.flow,
    phase: receipt.phase,
    phaseText: receipt.phaseText,
    rule: {
      feedId: receipt.rule.feedId,
      feedName: receipt.rule.feedName,
      strike: receipt.rule.strike.toString(),
      strikeExpo: receipt.rule.strikeExpo,
      endTs: receipt.rule.endTs,
      windowSecs: receipt.rule.windowSecs,
      maxConfBps: receipt.rule.maxConfBps,
    },
    settled: receipt.settled,
    voided: receipt.voided,
    checks: receipt.checks,
    failing: receipt.failing,
    facts: receipt.facts,
    urls: {
      market: `${ORIGIN}/market/${receipt.market}`,
      receipt: `${ORIGIN}/receipt/${receipt.market}`,
      api: `${ORIGIN}/api/receipt/${receipt.market}`,
    },
    trustNote:
      "Recomputed from public Solana devnet accounts by this endpoint; verify independently without trusting us via buildReceipt() or keyless `npm run verify` / `npm run market -- resolve`.",
  };
}

export function createReceiptHandler(deps?: ReceiptHandlerDeps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return async function handler(req: any, res: any) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    if (req.method && req.method !== "GET") {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.status(405).json({ error: "Method not allowed; use GET" });
      return;
    }

    const rawMarket =
      typeof req.query?.market === "string"
        ? req.query.market.trim()
        : typeof req.url === "string"
          ? req.url.split("?")[0].split("/").filter(Boolean).pop() ?? ""
          : "";

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (!PUBKEY_RE.test(rawMarket)) {
      res.status(400).json({ error: "Invalid Solana market address", market: rawMarket || null });
      return;
    }

    let pmMarket: PublicKey;
    try {
      pmMarket = new PublicKey(rawMarket);
    } catch {
      res.status(400).json({ error: "Invalid Solana market address", market: rawMarket });
      return;
    }

    const d = deps ?? defaultDeps();
    try {
      const [m, up] = await Promise.all([d.readMarket(pmMarket), d.readUpgradeAuthority()]);
      if (!m) {
        res.status(404).json({ error: "Not a Resolution Trust market on Solana devnet", market: rawMarket });
        return;
      }
      const now = (d.nowSecs ?? (() => Math.floor(Date.now() / 1000)))();
      const upgradeAuthority = up.authority ? up.authority.toBase58() : null;
      const receipt = buildReceipt(m, {
        now,
        upgradeAuthority,
        keepers: keepersConfig.keepers,
        builder: keepersConfig.builder,
        instructions: programInstructions(),
      });
      const payload = formatReceiptResponse(receipt, upgradeAuthority, now);
      res.setHeader(
        "Cache-Control",
        receipt.phase === "settled" || receipt.phase === "voided"
          ? "public, s-maxage=60, stale-while-revalidate=300"
          : "public, s-maxage=10, stale-while-revalidate=30",
      );
      res.status(200).json(payload);
    } catch (e) {
      res.status(502).json({
        error: "Failed to read market from Solana devnet",
        detail: e instanceof Error ? e.message : String(e),
      });
    }
  };
}

export default createReceiptHandler();
