/**
 * npm run keeper [-- --interval 2] [--discover 15] [--dry-run] [--once] [--only MARKET] [--log FILE]
 *
 * The public keeper: the "one honest watcher" the earliest-wins rule needs. It finds every unresolved Resolution Trust market,
 * submits the first valid in-window Pyth update it sees, and finalizes the market once the window and the finalize delay have
 * passed (legacy markets: resolves with the first valid in-window update). It needs no key except a funded devnet wallet for fees,
 * and no Hermes access: it only reads the Pyth push account on Solana.
 *
 * The program does not trust it: a later update can never replace an earlier one and finalize reads only what was recorded, so
 * running a keeper cannot make a market resolve any other way than its committed rule. See docs/keeper.md.
 */
import fs from "node:fs";
import { PublicKey } from "@solana/web3.js";
import { fetchEvidence, finalizeMarket, hasWallet, provider, resolveMarket, rtProgram, submitEvidence } from "../chain";
import { SOL_USD_FEED_ID, SOL_USD_PUSH, WALLET_PATH, explorerTx } from "../config";
import { decide, type KeeperAction, type KeeperFeed, type KeeperMarket } from "../keeper";
import { readPythAccount } from "../pyth";
import { FINALIZE_DELAY_SECS } from "../rules";
import { parseArgs, run } from "./args";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nowSecs = () => Math.floor(Date.now() / 1000);

run(async () => {
  const { flags } = parseArgs();
  const interval = Number(flags.interval ?? 2) * 1000, discoverEvery = Number(flags.discover ?? 15), dry = !!flags["dry-run"], once = !!flags.once;
  const only = flags.only && flags.only !== true ? String(flags.only) : null;
  const logFile = flags.log && flags.log !== true ? String(flags.log) : null;
  if (!dry && !hasWallet()) throw new Error(`the keeper needs a funded devnet wallet for fees at ${WALLET_PATH} (set RT_WALLET), or use --dry-run`);
  const p = provider();
  const program = rtProgram(p);
  const log = (event: string, data: Record<string, unknown> = {}) => {
    const line = { t: new Date().toISOString(), event, ...data };
    console.log(`${line.t} ${event.padEnd(10)} ${Object.entries(data).map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`).join(" ")}`);
    if (logFile) fs.appendFileSync(logFile, JSON.stringify(line) + "\n");
  };
  log("start", { wallet: p.wallet.publicKey.toBase58(), dryRun: dry, intervalSecs: interval / 1000, finalizeDelaySecs: FINALIZE_DELAY_SECS });

  interface Tracked { pm: PublicKey; rec: any; evidenceFlow: boolean; retryAt: number; stuckReported: boolean }
  const tracked = new Map<string, Tracked>();
  let lastDiscover = 0;
  let stop = false;
  process.on("SIGINT", () => { stop = true; });

  while (!stop) {
    const t = nowSecs();
    if (t - lastDiscover >= discoverEvery || lastDiscover === 0) {
      lastDiscover = t;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const all = await (program.account as any).record.all();
        for (const { account } of all as { account: any }[]) {
          const pm = account.pmMarket as PublicKey, key = pm.toBase58();
          if (only && key !== only) continue;
          if (account.outcome !== 0) { tracked.delete(key); continue; }
          const prev = tracked.get(key);
          if (prev) { prev.rec = account; continue; }
          const evidenceFlow = (await fetchEvidence(p, pm)) !== null;
          tracked.set(key, { pm, rec: account, evidenceFlow, retryAt: 0, stuckReported: false });
          log("tracking", { market: key, flow: evidenceFlow ? "earliest-wins" : "legacy", endsAt: new Date(Number(account.endTs.toString()) * 1000).toISOString() });
        }
      } catch (e) { log("rpc-error", { during: "discover", error: String((e as Error).message).slice(0, 120) }); }
    }

    // read the feed only if some market is inside its window
    const active = [...tracked.values()].filter((m) => { const end = Number(m.rec.endTs.toString()); return t >= end && t <= end + m.rec.windowSecs + FINALIZE_DELAY_SECS + 10 && !m.stuckReported; });
    let feed: KeeperFeed | null = null;
    if (active.length) {
      try { const px = await readPythAccount(p.connection, SOL_USD_PUSH); feed = { feedId: px.feedId, price: px.price, conf: px.conf, expo: px.expo, publishTime: px.publishTime }; }
      catch (e) { log("rpc-error", { during: "feed", error: String((e as Error).message).slice(0, 120) }); }
    }

    for (const m of active) {
      if (t < m.retryAt) continue;
      const key = m.pm.toBase58();
      try {
        const ev = m.evidenceFlow ? await fetchEvidence(p, m.pm) : null;
        const market: KeeperMarket = {
          evidenceFlow: m.evidenceFlow, outcome: m.rec.outcome,
          rule: { feedId: Buffer.from(m.rec.feedId).toString("hex"), strike: BigInt(m.rec.strike.toString()), strikeExpo: m.rec.strikeExpo, endTs: Number(m.rec.endTs.toString()), windowSecs: m.rec.windowSecs, maxConfBps: m.rec.maxConfBps },
          bestPublishTime: ev ? ev.bestPublishTime.toNumber() : 0,
        };
        if (market.rule.feedId !== SOL_USD_FEED_ID) continue; // only SOL/USD has a known push account
        const action: KeeperAction = decide(t, market, feed);
        if (action.kind === "wait" || action.kind === "done") continue;
        if (action.kind === "stuck") { m.stuckReported = true; log("stuck", { market: key, why: action.why }); continue; }
        if (dry) { log("would-" + action.kind, { market: key, ...("publishTime" in action ? { publishTime: action.publishTime } : {}) }); m.retryAt = t + 30; continue; }
        const sig = action.kind === "submit" ? await submitEvidence(p, m.pm) : action.kind === "resolve" ? await resolveMarket(p, m.pm) : await finalizeMarket(p, m.pm);
        log(action.kind === "submit" ? "submitted" : action.kind === "resolve" ? "resolved" : "finalized", { market: key, ...("publishTime" in action ? { publishTime: action.publishTime } : {}), tx: explorerTx(sig) });
        if (action.kind !== "submit") tracked.delete(key);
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
