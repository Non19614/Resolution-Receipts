import { PublicKey } from "@solana/web3.js";
import { PYTH_FEEDS, RT_PROGRAM_ID } from "../../../src/constants";
import { readPythAccount } from "../../../src/pyth";
import { KEEPERS } from "../config";
import { h, iso, nowSecs, short } from "../dom";
import { conn, liveStats } from "../state";
import { humanError, sealLoader, skeletonCard, verifiedBadge } from "../ui";
import { explorer } from "./common";

function ago(secs: number): string {
  if (secs < 60) return `${secs}s ago`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m ${secs % 60}s ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m ago`;
  return `${Math.floor(secs / 86400)}d ago`;
}

export async function renderStatus(root: HTMLElement) {
  const countersEl = h("div", {}, sealLoader("Reading live counters, program authority, and keeper heartbeats from Solana devnet…"));
  const progEl = h("div");
  const keepersEl = h("div", {}, skeletonCard("Checking keeper SOL balances and latest confirmed heartbeats…", 2));
  const feedsEl = h("div", {}, skeletonCard("Probing 6 Pyth devnet push feeds…", 3));

  root.append(
    h("p", { class: "eyebrow" }, "Live browser telemetry · Zero backend cache"),
    h("h1", {}, "System status & keeper heartbeat"),
    h("p", { class: "lead" }, "Read directly from Solana devnet in your browser — program immutability, on-chain counters, keeper heartbeats, and Pyth feed freshness."),
    h("h2", {}, "Live devnet counters"),
    countersEl,
    h("h2", {}, "Program immutability"),
    progEl,
    h("h2", {}, "Keeper heartbeat"),
    h("p", { class: "small muted", style: "margin-top:-6px" }, "Each keeper's live devnet SOL balance, most recent confirmed on-chain transaction, and total markets settled or voided. Keepers only submit transactions when a market needs action, so idle gaps between markets are normal."),
    keepersEl,
    h("h2", {}, "Pyth devnet push feeds"),
    feedsEl,
  );

  // 1. Live stats + program authority + keeper stats
  liveStats(true)
    .then(async ({ snap, stats, receipts }) => {
      countersEl.replaceChildren(
        h(
          "div",
          { class: "figures-card spot rise" },
          h(
            "div",
            { class: "figures" },
            h("div", { class: "figure" }, h("div", { class: "fig-label" }, "Markets created"), h("div", { class: "fig-val" }, stats.created), h("div", { class: "fig-note" }, `${stats.earliestWins} earliest-wins · ${stats.legacy} legacy`)),
            h("div", { class: "figure" }, h("div", { class: "fig-label" }, "Settled by keepers"), h("div", { class: "fig-val mint" }, stats.settledByKeeper), h("div", { class: "fig-note" }, `${stats.settled} settled total · ${stats.voided} voided · ${stats.open} open`)),
            h("div", { class: "figure" }, h("div", { class: "fig-label" }, "Mismatches"), h("div", { class: `fig-val ${stats.mismatches > 0 ? "coral" : "mint"}` }, stats.mismatches), h("div", { class: "fig-note" }, `of ${stats.settled + stats.voided} checked · ${stats.stuck} awaiting void`)),
          ),
        ),
      );

      const frozen = snap.upgrade === null;
      progEl.replaceChildren(
        h(
          "div",
          { class: `callout ${frozen ? "ok" : "bad"} rise` },
          h("div", { class: "row", style: "margin-bottom:6px" },
            verifiedBadge(frozen ? "Upgrade authority FROZEN (Authority: none)" : `Upgrade authority active (${snap.upgrade})`, frozen, "bad"),
            h("a", { class: "small mono", href: explorer(RT_PROGRAM_ID.toBase58()), target: "_blank", rel: "noreferrer" }, short(RT_PROGRAM_ID.toBase58())),
          ),
          h("div", { class: "small" },
            frozen
              ? "Verified on-chain from ProgramData: nobody can upgrade the Resolution Trust program or add a rule-editing instruction."
              : "Warning: the program deployer still holds upgrade authority.",
          ),
        ),
      );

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
          const ageStr = lastTime ? `${ago(Math.max(0, nowSecs() - lastTime))} (${iso(lastTime)})` : "no on-chain tx yet";
          return h(
            "tr",
            {},
            h("td", { "data-label": "Keeper wallet" },
              h("a", { href: explorer(k.pubkey), target: "_blank", rel: "noreferrer", class: "mono", style: "font-weight:600" }, short(k.pubkey)),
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
      keepersEl.replaceChildren(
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
      keepersEl.replaceChildren();
    });

  // 2. Live Pyth feed health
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
          h("td", { "data-label": "Asset" }, h("strong", {}, f.label)),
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
