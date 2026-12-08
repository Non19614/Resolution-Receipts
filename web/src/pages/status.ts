import { PublicKey } from "@solana/web3.js";
import { PYTH_FEEDS, RT_PROGRAM_ID } from "../../../src/constants";
import { readPythAccount } from "../../../src/pyth";
import { KEEPERS } from "../config";
import { assetIcon } from "../assetIcons";
import { h, iso, nowSecs, short } from "../dom";
import { faucetFallbackBox, fetchFaucetStatus, killSwitchLabel } from "../faucetUi";
import { conn, liveStats } from "../state";
import { folioStamp, heartbeatEcg, humanError, skeletonCard, verifiedBadge } from "../ui";
import { explorer } from "./common";

function ago(secs: number): string {
  if (secs < 60) return `${secs}s ago`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m ${secs % 60}s ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m ago`;
  return `${Math.floor(secs / 86400)}d ago`;
}

export async function renderStatus(root: HTMLElement) {
  const countersEl = h("div", {}, skeletonCard("Reading live counters, program authority, and keeper heartbeats from Solana devnet…", 2));
  const progEl = h("div");
  const heartbeatEl = h("div", {}, skeletonCard("Checking keeper SOL balances and latest confirmed heartbeats…", 2));
  const faucetEl = h("div", { id: "status-faucet" }, skeletonCard("Checking devnet faucet balance, daily quota, and kill-switch state…", 2));
  const feedsEl = h("div", {}, skeletonCard("Probing 6 Pyth devnet push feeds…", 3));

  root.append(
    h("p", { class: "eyebrow" }, "Live browser telemetry · Zero backend cache"),
    h("h1", {}, "System status & ", h("em", {}, "keeper heartbeat")),
    h("p", { class: "lead" }, "Read directly from Solana devnet in your browser — program immutability, on-chain counters, keeper heartbeats, devnet faucet quota, and Pyth feed freshness."),
    h("h2", {}, "Live devnet counters"),
    countersEl,
    h("h2", {}, "Program immutability"),
    progEl,
    h("h2", {}, "Keeper heartbeat"),
    h("p", { class: "small muted", style: "margin-top:-6px" }, "Each keeper's live devnet SOL balance, most recent confirmed on-chain transaction, and total markets settled or voided. Keepers only submit transactions when a market needs action, so idle gaps between markets are normal."),
    heartbeatEl,
    h("h2", {}, "Devnet faucet (convenience service)"),
    h("p", { class: "small muted", style: "margin-top:-6px" }, "Optional Vercel + Upstash KV devnet-only faucet. It cannot affect markets, rules, prices, or settlements."),
    faucetEl,
    h("h2", {}, "Pyth devnet push feeds"),
    feedsEl,
  );

  // 1. Live stats + program authority + keeper telemetry
  liveStats(true)
    .then(async ({ snap, stats, receipts }) => {
      countersEl.replaceChildren(
        h(
          "div",
          { class: "stat-strip rise" },
          h("div", { class: "stat-cell" },
            h("div", { class: "stat-n" }, String(stats.created)),
            h("div", { class: "stat-l" }, "Markets created"),
            h("div", { class: "stat-sub" }, `${stats.earliestWins} earliest-wins · ${stats.legacy} legacy`),
          ),
          h("div", { class: "stat-cell" },
            h("div", { class: "stat-n ok" }, String(stats.settledByKeeper)),
            h("div", { class: "stat-l" }, "Settled by keepers"),
            h("div", { class: "stat-sub" }, `${stats.settled} settled total · ${stats.voided} voided · ${stats.open} open`),
          ),
          h("div", { class: "stat-cell" },
            h("div", { class: `stat-n ${stats.mismatches > 0 ? "bad" : "ok"}` }, String(stats.mismatches)),
            h("div", { class: "stat-l" }, "Mismatches"),
            h("div", { class: "stat-sub" }, `of ${stats.settled + stats.voided} checked · ${stats.stuck} awaiting void`),
          ),
        ),
      );

      const frozen = snap.upgrade === null;
      progEl.replaceChildren(
        h(
          "div",
          { class: "folio rise" },
          h("div", { class: "spread" },
            h("div", {},
              h("div", { class: "folio-serial" }, `PROGRAMDATA CHECK · ${RT_PROGRAM_ID.toBase58().slice(0, 8)}…`),
              h("div", { class: "row", style: "margin-bottom:6px" },
                verifiedBadge(frozen ? "Upgrade authority frozen" : `Upgrade authority active (${snap.upgrade})`, frozen, "bad"),
                h("a", { class: "small mono", href: explorer(RT_PROGRAM_ID.toBase58()), target: "_blank", rel: "noreferrer" }, short(RT_PROGRAM_ID.toBase58())),
              ),
              h("p", { class: "small muted", style: "margin:4px 0 0" },
                frozen
                  ? "Verified live on-chain from Solana ProgramData (Authority: none): nobody can upgrade the Resolution Trust program or add a rule-editing instruction."
                  : "Warning: the program deployer still holds upgrade authority.",
              ),
            ),
            folioStamp(frozen ? "FROZEN · NONE" : "UPGRADEABLE", frozen ? "ok" : "bad", true),
          ),
        ),
      );

      let latestTxTime: number | null = null;
      let latestKeeperLabel = KEEPERS[0]?.label ?? "Keeper";
      const rows = await Promise.all(
        KEEPERS.map(async (k) => {
          const pk = new PublicKey(k.pubkey);
          const settledCount = receipts.filter((r) => r.settled?.settler === k.pubkey).length;
          const voidedCount = receipts.filter((r) => r.voided?.settler === k.pubkey).length;
          let sol = "?", lastTx: string | null = null, lastTime: number | null = null;
          try { sol = ((await conn.getBalance(pk)) / 1e9).toFixed(4) + " SOL"; } catch { /* ignore */ }
          try {
            const sigs = await conn.getSignaturesForAddress(pk, { limit: 1 }, "confirmed");
            if (sigs[0]) { lastTx = sigs[0].signature; lastTime = sigs[0].blockTime ?? null; }
          } catch { /* ignore */ }
          if (lastTime && (!latestTxTime || lastTime > latestTxTime)) {
            latestTxTime = lastTime;
            latestKeeperLabel = k.label;
          }
          const ageStr = lastTime ? `${ago(Math.max(0, nowSecs() - lastTime))} (${iso(lastTime)})` : "no on-chain tx yet";
          return h(
            "tr",
            {},
            h("td", { "data-label": "Keeper wallet" },
              h("div", { class: "row", style: "gap:8px" },
                lastTime ? h("span", { class: "pulse-dot", "aria-hidden": "true" }) : null,
                h("a", { href: explorer(k.pubkey), target: "_blank", rel: "noreferrer", class: "mono", style: "font-weight:600" }, short(k.pubkey)),
              ),
              h("div", { class: "small muted" }, k.label),
            ),
            h("td", { "data-label": "Devnet SOL", class: "mono" }, sol),
            h("td", { "data-label": "On-chain work" }, `${settledCount} settled · ${voidedCount} voided`),
            h(
              "td",
              { "data-label": "Last confirmed tx" },
              lastTx
                ? h("div", {}, h("a", { href: explorer(lastTx, "tx"), target: "_blank", rel: "noreferrer", class: "mono" }, lastTx.slice(0, 12) + "…"), h("div", { class: "small muted" }, ageStr))
                : h("span", { class: "muted" }, ageStr),
            ),
          );
        }),
      );

      const hbSummary = latestTxTime
        ? `Last confirmed action ${ago(Math.max(0, nowSecs() - latestTxTime))} via ${latestKeeperLabel}`
        : "Watching Solana devnet for markets entering settlement windows";

      heartbeatEl.replaceChildren(
        h(
          "div",
          { class: "folio rise" },
          h("div", { class: "spread" },
            h("div", {},
              h("div", { class: "folio-serial" }, "PERMISSIONLESS KEEPER CHRONOMETER"),
              h("div", { class: "row", style: "gap:9px" },
                h("span", { class: "pulse-dot", "aria-hidden": "true" }),
                h("strong", {}, "Devnet settlement watcher telemetry"),
              ),
              h("div", { class: "small muted", style: "margin-top:4px" }, hbSummary),
            ),
            h("span", { class: "badge ok" }, `${stats.settledByKeeper} settled · ${stats.voided} voided`),
          ),
          heartbeatEcg(),
          h("div", { class: "small muted" }, "Anyone can run the same open-source keeper (", h("code", {}, "npm run keeper"), "). The on-chain program never trusts the caller — it enforces earliest-in-window Pyth updates and rejects later ones with NotEarlier."),
        ),
        h(
          "div",
          { class: "table-wrap stack rise" },
          h(
            "table",
            {},
            h("thead", {}, h("tr", {}, h("th", {}, "Keeper wallet"), h("th", {}, "Devnet SOL"), h("th", {}, "On-chain work"), h("th", {}, "Last confirmed tx (heartbeat)"))),
            h("tbody", {}, ...rows),
          ),
        ),
      );
    })
    .catch((e) => {
      countersEl.replaceChildren(h("div", { class: "callout bad" }, humanError(e, "Could not read devnet")));
      progEl.replaceChildren();
      heartbeatEl.replaceChildren();
    });

  // 2. Devnet faucet status (balance, remaining daily quota, kill-switch state)
  fetchFaucetStatus()
    .then((f) => {
      const ready = f.status === "ready";
      const badgeTone = ready ? "ok" : f.status === "capped" || f.status === "disabled" ? "warn" : "bad";
      const badgeText =
        f.status === "ready"
          ? "READY"
          : f.status === "capped"
            ? "DAILY CAP REACHED"
            : f.status === "empty"
              ? "EMPTY"
              : f.status === "disabled"
                ? "DISABLED"
                : "NOT CONFIGURED";
      const solTxt = typeof f.solBalance === "number" ? `${f.solBalance.toFixed(4)} SOL` : "—";
      const usdcTxt = typeof f.musdcBalance === "number" ? `${f.musdcBalance.toFixed(2)} mUSDC` : "—";
      const quotaTxt = f.dailyCap ? `${f.dailyCap.remaining} / ${f.dailyCap.limit} left today` : "—";
      const resetTxt = f.dailyCap?.resetAtUtc ? `Resets ${f.dailyCap.resetAtUtc.replace("T", " ").replace(".000Z", " UTC")}` : "";
      const grantTxt = f.grant ? `${f.grant.sol} SOL + ${f.grant.musdc} mUSDC per wallet (incl. ~${f.grant.ataRentSol ?? 0.00204} SOL ATA rent)` : "";
      const ksTxt = killSwitchLabel(f);

      const fallback = !ready
        ? faucetFallbackBox(
            f.message ??
              f.error ??
              (f.status === "empty"
                ? "Faucet balance is below the reserve floor."
                : f.status === "capped"
                  ? `Daily cap reached (${f.dailyCap?.limit ?? 40} claims/day).`
                  : "Faucet is currently paused or not configured."),
          )
        : null;

      faucetEl.replaceChildren(
        h(
          "div",
          { class: "folio rise" },
          h("div", { class: "spread" },
            h("div", {},
              h("div", { class: "folio-serial" }, "DEVNET FAUCET · VERCEL + UPSTASH KV"),
              h("div", { class: "row", style: "gap:8px;flex-wrap:wrap" },
                h("span", { class: `badge ${badgeTone}`, id: "faucet-status-badge" }, badgeText),
                h("span", { class: "small muted", id: "faucet-killswitch" }, `Kill switch: ${ksTxt}`),
                f.faucetPubkey
                  ? h("a", { class: "small mono", href: explorer(f.faucetPubkey), target: "_blank", rel: "noreferrer" }, short(f.faucetPubkey))
                  : null,
              ),
            ),
            h("span", { class: "small mono muted" }, grantTxt),
          ),
          h(
            "div",
            { class: "stat-strip", style: "margin-top:12px" },
            h("div", { class: "stat-cell" },
              h("div", { class: "stat-n mono", id: "faucet-sol-bal" }, solTxt),
              h("div", { class: "stat-l" }, "Faucet SOL balance"),
              h("div", { class: "stat-sub" }, `Reserve floor: ${f.reserveFloorSol ?? 0.02704} SOL`),
            ),
            h("div", { class: "stat-cell" },
              h("div", { class: "stat-n mono", id: "faucet-musdc-bal" }, usdcTxt),
              h("div", { class: "stat-l" }, "Faucet mUSDC balance"),
              h("div", { class: "stat-sub" }, "25 mUSDC per claim"),
            ),
            h("div", { class: "stat-cell" },
              h("div", { class: `stat-n mono ${ready ? "ok" : ""}`, id: "faucet-quota" }, quotaTxt),
              h("div", { class: "stat-l" }, "Daily quota remaining"),
              h("div", { class: "stat-sub" }, `${resetTxt} · 1/wallet/24h · ${f.limits?.perIpDaily ?? 10}/IP/day`),
            ),
          ),
          fallback,
        ),
      );
    })
    .catch(() => {
      faucetEl.replaceChildren(faucetFallbackBox("Could not reach /api/faucet right now."));
    });

  // 3. Live Pyth feed health
  Promise.all(
    PYTH_FEEDS.map(async (f) => {
      try {
        const px = await readPythAccount(conn, f.pushAccount);
        const age = Math.max(0, nowSecs() - px.publishTime);
        const val = (Number(px.price) * 10 ** px.expo).toFixed(f.strikeExpo <= -4 ? 4 : 2);
        const fresh = age <= 300;
        return h(
          "tr",
          {},
          h("td", { "data-label": "Asset" },
            h("div", { class: "row", style: "gap:8px" },
              assetIcon(f.name, 22),
              fresh ? h("span", { class: "pulse-dot", "aria-hidden": "true" }) : null,
              h("strong", {}, f.label),
            ),
          ),
          h("td", { "data-label": "Spot price", class: "mono" }, `$${val}`),
          h("td", { "data-label": "Devnet freshness" }, h("span", { class: `badge ${fresh ? "ok" : "warn"}` }, fresh ? `fresh (${age}s)` : `slow (${ago(age)})`)),
          h("td", { "data-label": "Pyth push account" }, h("a", { href: explorer(f.pushAccount.toBase58()), target: "_blank", rel: "noreferrer", class: "mono" }, short(f.pushAccount.toBase58()))),
        );
      } catch {
        return h(
          "tr",
          {},
          h("td", { "data-label": "Asset" }, f.label),
          h("td", { "data-label": "Spot price", class: "mono" }, "—"),
          h("td", { "data-label": "Devnet freshness" }, h("span", { class: "badge bad" }, "unreachable")),
          h("td", { "data-label": "Pyth push account", class: "mono" }, short(f.pushAccount.toBase58())),
        );
      }
    }),
  ).then((rows) => {
    feedsEl.replaceChildren(
      h(
        "div",
        { class: "table-wrap stack rise" },
        h(
          "table",
          {},
          h("thead", {}, h("tr", {}, h("th", {}, "Asset"), h("th", {}, "Spot price"), h("th", {}, "Devnet freshness"), h("th", {}, "Pyth push account"))),
          h("tbody", {}, ...rows),
        ),
      ),
    );
  });
}
