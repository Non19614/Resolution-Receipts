/**
 * npm run keeper [-- --interval 2] [--discover 15] [--dry-run] [--once] [--no-void] [--only MARKET] [--log FILE]
 *
 * The public keeper: the "one honest watcher" the earliest-wins rule needs. It finds every unresolved Resolution Trust market,
 * submits the first valid in-window Pyth update it sees, finalizes once the window and finalize delay pass, and voids markets
 * that received no valid in-window update once the void delay passes (unless --no-void is set).
 *
 * Reliability: uses RT_RPC_URL (recommended: a dedicated devnet RPC) with optional RT_RPC_FALLBACK failover and retries on
 * transient network errors. RPC URL query parameters / credentials are redacted from all logs.
 */
import fs from "node:fs";
import { Connection, PublicKey } from "@solana/web3.js";
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { fetchEvidence, finalizeMarket, hasWallet, loadWallet, resolveMarket, rtProgram, submitEvidence, voidMarket } from "../chain";
import { RPC_URL, WALLET_PATH, explorerTx } from "../config";
import { feedById } from "../constants";
import { decide, type KeeperAction, type KeeperFeed, type KeeperMarket } from "../keeper";
import { readPythAccount } from "../pyth";
import { FINALIZE_DELAY_SECS, VOID_DELAY_SECS } from "../rules";
import { fireAndForgetAnnouncement, telegramConfigFromEnv } from "../telegram";
import { parseArgs, run } from "./args";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nowSecs = () => Math.floor(Date.now() / 1000);

/** Strip query strings, paths containing keys, and basic auth so RPC secrets never appear in logs. */
function redactRpc(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}`;
  } catch {
    return "<custom-rpc>";
  }
}

run(async () => {
  const { flags } = parseArgs();
  const interval = Number(flags.interval ?? 2) * 1000;
  const discoverEvery = Number(flags.discover ?? 15);
  const dry = !!flags["dry-run"];
  const once = !!flags.once;
  const allowVoid = !flags["no-void"];
  const only = flags.only && flags.only !== true ? String(flags.only) : null;
  const logFile = flags.log && flags.log !== true ? String(flags.log) : null;
  if (!dry && !hasWallet()) throw new Error(`the keeper needs a funded devnet wallet for fees at ${WALLET_PATH} (set RT_WALLET), or use --dry-run`);

  const rpcUrls = [RPC_URL, ...(process.env.RT_RPC_FALLBACK ? [process.env.RT_RPC_FALLBACK] : [])].filter(Boolean);
  const kp = hasWallet() ? loadWallet() : undefined;
  const makeProvider = (url: string) =>
    new AnchorProvider(new Connection(url, "confirmed"), new Wallet(kp ?? loadWallet()), { commitment: "confirmed", preflightCommitment: "confirmed" });

  let rpcIdx = 0;
  const providers = rpcUrls.map((u) => (dry && !hasWallet() ? new AnchorProvider(new Connection(u, "confirmed"), { publicKey: PublicKey.default, signTransaction: async <T>(t: T) => t, signAllTransactions: async <T>(t: T[]) => t } as never, { commitment: "confirmed" }) : makeProvider(u)));
  const currentProvider = () => providers[rpcIdx];

  const log = (event: string, data: Record<string, unknown> = {}) => {
    const line = { t: new Date().toISOString(), event, ...data };
    console.log(`${line.t} ${event.padEnd(10)} ${Object.entries(data).map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`).join(" ")}`);
    if (logFile) fs.appendFileSync(logFile, JSON.stringify(line) + "\n");
  };

  async function withRpc<T>(label: string, fn: (p: AnchorProvider) => Promise<T>, attempts = 3): Promise<T> {
    let lastErr: unknown;
    for (let i = 0; i < attempts; i++) {
      const p = currentProvider();
      try {
        return await fn(p);
      } catch (e) {
        lastErr = e;
        if (providers.length > 1) {
          rpcIdx = (rpcIdx + 1) % providers.length;
          log("rpc-failover", { during: label, to: redactRpc(rpcUrls[rpcIdx]) });
        }
        if (i + 1 < attempts) await sleep(500 * (i + 1));
      }
    }
    throw lastErr;
  }

  const tgConfig = telegramConfigFromEnv();
  log("start", {
    wallet: currentProvider().wallet.publicKey.toBase58(),
    rpc: redactRpc(rpcUrls[0]),
    fallbackRpc: rpcUrls[1] ? redactRpc(rpcUrls[1]) : "none",
    dryRun: dry,
    autoVoid: allowVoid,
    intervalSecs: interval / 1000,
    finalizeDelaySecs: FINALIZE_DELAY_SECS,
    voidDelaySecs: VOID_DELAY_SECS,
    telegramEnabled: tgConfig.enabled,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Tracked { pm: PublicKey; rec: any; evidenceFlow: boolean; retryAt: number; stuckReported: boolean }
  const tracked = new Map<string, Tracked>();
  let lastDiscover = 0;
  let stop = false;
  process.on("SIGINT", () => { stop = true; });
  process.on("SIGTERM", () => { stop = true; });

  while (!stop) {
    const t = nowSecs();
    if (t - lastDiscover >= discoverEvery || lastDiscover === 0) {
      lastDiscover = t;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const all: { account: any }[] = await withRpc("discover", (p) => (rtProgram(p).account as any).record.all());
        for (const { account } of all) {
          const pm = account.pmMarket as PublicKey, key = pm.toBase58();
          if (only && key !== only) continue;
          if (account.outcome !== 0) { tracked.delete(key); continue; }
          const prev = tracked.get(key);
          if (prev) { prev.rec = account; continue; }
          const evidenceFlow = (await withRpc("evidence-init", (p) => fetchEvidence(p, pm))) !== null;
          tracked.set(key, { pm, rec: account, evidenceFlow, retryAt: 0, stuckReported: false });
          log("tracking", { market: key, flow: evidenceFlow ? "earliest-wins" : "legacy", endsAt: new Date(Number(account.endTs.toString()) * 1000).toISOString(), windowSecs: account.windowSecs });
        }
      } catch (e) { log("rpc-error", { during: "discover", error: String((e as Error).message).slice(0, 120) }); }
    }

    // Markets whose event has started and still need settlement, finalization, or voiding.
    const active = [...tracked.values()].filter((m) => {
      const end = Number(m.rec.endTs.toString());
      return t >= end && !m.stuckReported;
    });
    // Poll only the Pyth push accounts needed by markets currently inside their submission window.
    const neededFeeds = new Map<string, PublicKey>();
    for (const m of active) {
      const end = Number(m.rec.endTs.toString());
      if (t <= end + m.rec.windowSecs + 10) {
        const fid = Buffer.from(m.rec.feedId).toString("hex");
        const info = feedById(fid);
        if (info) neededFeeds.set(fid, info.pushAccount);
      }
    }
    const feeds = new Map<string, KeeperFeed>();
    for (const [fid, push] of neededFeeds) {
      try {
        const px = await withRpc("feed", (p) => readPythAccount(p.connection, push));
        feeds.set(fid, { feedId: px.feedId, price: px.price, conf: px.conf, expo: px.expo, publishTime: px.publishTime });
      } catch (e) { log("rpc-error", { during: "feed", feed: fid.slice(0, 8), error: String((e as Error).message).slice(0, 120) }); }
    }

    for (const m of active) {
      if (t < m.retryAt) continue;
      const key = m.pm.toBase58();
      try {
        const ev = m.evidenceFlow ? await withRpc("evidence", (p) => fetchEvidence(p, m.pm)) : null;
        const fid = Buffer.from(m.rec.feedId).toString("hex");
        const feedInfo = feedById(fid);
        if (!feedInfo) continue; // unknown feed with no configured push account
        const market: KeeperMarket = {
          evidenceFlow: m.evidenceFlow,
          outcome: m.rec.outcome,
          rule: {
            feedId: fid,
            strike: BigInt(m.rec.strike.toString()),
            strikeExpo: m.rec.strikeExpo,
            endTs: Number(m.rec.endTs.toString()),
            windowSecs: m.rec.windowSecs,
            maxConfBps: m.rec.maxConfBps,
          },
          bestPublishTime: ev ? ev.bestPublishTime.toNumber() : 0,
        };
        const action: KeeperAction = decide(t, market, feeds.get(fid) ?? null);
        if (action.kind === "wait" || action.kind === "done") continue;
        if (action.kind === "stuck") { m.stuckReported = true; log("stuck", { market: key, why: action.why }); continue; }
        if (action.kind === "void" && !allowVoid) { m.stuckReported = true; log("voidable", { market: key, why: action.why }); continue; }
        if (dry) { log("would-" + action.kind, { market: key, feed: feedInfo.name, ...("publishTime" in action ? { publishTime: action.publishTime } : {}) }); m.retryAt = t + 30; continue; }

        const sig = await withRpc(action.kind, (p) =>
          action.kind === "submit"
            ? submitEvidence(p, m.pm, feedInfo.pushAccount)
            : action.kind === "resolve"
              ? resolveMarket(p, m.pm, feedInfo.pushAccount)
              : action.kind === "void"
                ? voidMarket(p, m.pm)
                : finalizeMarket(p, m.pm),
          2,
        );
        const verb = action.kind === "submit" ? "submitted" : action.kind === "resolve" ? "resolved" : action.kind === "void" ? "voided" : "finalized";
        log(verb, { market: key, ...("publishTime" in action ? { publishTime: action.publishTime } : {}), tx: explorerTx(sig) });
        if (action.kind !== "submit") {
          tracked.delete(key);
          // Detached read-only Telegram announcement (feature-flagged, try/catch, short timeout, never blocks settlement)
          fireAndForgetAnnouncement({ market: key, config: tgConfig, onLog: (ev, data) => log(ev, data) });
        }
      } catch (e) {
        const msg = String((e as Error).message ?? e).split("\n")[0].slice(0, 160);
        log("error", { market: key, error: msg });
        m.retryAt = t + 10; // a refused submission (for example NotEarlier) must not be retried every poll
      }
    }
    if (once) break;
    await sleep(interval);
  }
  log("stop");
});
