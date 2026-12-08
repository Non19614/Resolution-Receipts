import keepersConfig from "../../../config/keepers.json";
import { buildReceipt, type Receipt } from "../../../src/receipt";
import { listMarkets, programInstructions, readUpgradeAuthority } from "../../../src/read";
import { assetIcon } from "../assetIcons";
import { h, nowSecs } from "../dom";
import { conn } from "../state";
import { emptyState, folioStamp, humanError, skeletonCard } from "../ui";

type FilterKind = "all" | "passed" | "failed" | "settled" | "voided" | "open";

export async function renderAudit(root: HTMLElement) {
  const summaryMount = h("div", {}, skeletonCard("Reading every market directly from Solana devnet…", 2));
  const tableMount = h("div", {}, skeletonCard("Recomputing receipts with buildReceipt() (same logic as CLI)…", 4));
  const filterBar = h("div", { class: "row", style: "margin:18px 0 12px;gap:8px;flex-wrap:wrap" });

  let receipts: Receipt[] = [];
  let activeFilter: FilterKind = "all";

  function renderTable() {
    const filtered = receipts.filter((r) => {
      if (activeFilter === "passed") return r.failing.length === 0;
      if (activeFilter === "failed") return r.failing.length > 0;
      if (activeFilter === "settled") return r.phase === "settled";
      if (activeFilter === "voided") return r.phase === "voided";
      if (activeFilter === "open") return r.phase !== "settled" && r.phase !== "voided";
      return true;
    });

    const buttons: [FilterKind, string][] = [
      ["all", `All (${receipts.length})`],
      ["passed", `Pass (${receipts.filter((r) => r.failing.length === 0).length})`],
      ["failed", `Fail (${receipts.filter((r) => r.failing.length > 0).length})`],
      ["settled", `Settled (${receipts.filter((r) => r.phase === "settled").length})`],
      ["voided", `Voided (${receipts.filter((r) => r.phase === "voided").length})`],
      ["open", `Open (${receipts.filter((r) => r.phase !== "settled" && r.phase !== "voided").length})`],
    ];
    filterBar.replaceChildren(
      ...buttons.map(([k, label]) =>
        h(
          "button",
          {
            class: `btn small ${activeFilter === k ? "" : "ghost"}`,
            type: "button",
            onclick: () => {
              activeFilter = k;
              renderTable();
            },
          },
          label,
        ),
      ),
    );

    if (!filtered.length) {
      tableMount.replaceChildren(emptyState("No markets match this filter", "Switch back to All to inspect every on-chain receipt."));
      return;
    }

    const rows = filtered.map((r) => {
      const passed = r.checks.filter((c) => c.ok).length;
      const allOk = r.failing.length === 0;
      const statusText = r.settled ? `Settled ${r.settled.outcome}` : r.voided ? "Voided" : r.phase;
      const settler = r.settled
        ? `${r.settled.settler.slice(0, 8)}… (${r.settled.settlerKind})`
        : r.voided
          ? `${r.voided.settler.slice(0, 8)}… (${r.voided.settlerKind})`
          : "—";
      return h(
        "tr",
        {},
        h(
          "td",
          { "data-label": "Market" },
          h(
            "div",
            { class: "row", style: "gap:10px;align-items:flex-start;flex-wrap:nowrap" },
            assetIcon(r.rule.feedName, 22),
            h(
              "div",
              { style: "min-width:0" },
              h("a", { href: `/receipt/${r.market}`, "data-link": true, style: "font-weight:600" }, r.name),
              h("div", { class: "small muted mono" }, `${r.rule.feedName} · ${r.market.slice(0, 10)}… · ${r.flow}`),
            ),
          ),
        ),
        h("td", { "data-label": "Phase / Outcome" }, statusText),
        h("td", { "data-label": "Checks", class: "mono" }, `${passed}/${r.checks.length}`),
        h(
          "td",
          { "data-label": "Result" },
          allOk
            ? h("span", { class: "badge ok" }, "PASS")
            : h("span", { class: "badge bad" }, `FAIL (${r.failing.join(", ")})`),
        ),
        h("td", { "data-label": "Settler", class: "small mono muted" }, settler),
        h("td", { "data-label": "Receipt" }, h("a", { href: `/receipt/${r.market}`, "data-link": true }, "Open ↗")),
      );
    });

    tableMount.replaceChildren(
      h(
        "div",
        { class: "table-wrap" },
        h(
          "table",
          { id: "audit-table" },
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              h("th", {}, "Market"),
              h("th", {}, "Phase / Outcome"),
              h("th", {}, "Checks"),
              h("th", {}, "Result"),
              h("th", {}, "Settler"),
              h("th", {}, "Audit"),
            ),
          ),
          h("tbody", {}, ...rows),
        ),
      ),
    );
  }

  async function runAudit() {
    summaryMount.replaceChildren(skeletonCard("Reading every market directly from Solana devnet…", 2));
    tableMount.replaceChildren(skeletonCard("Recomputing every receipt in your browser…", 4));
    try {
      const [markets, ua] = await Promise.all([listMarkets(conn), readUpgradeAuthority(conn)]);
      const upgradeAuthority = ua.authority ? ua.authority.toBase58() : null;
      const now = nowSecs();
      const instructions = programInstructions();
      const opts = {
        now,
        upgradeAuthority,
        keepers: keepersConfig.keepers,
        builder: keepersConfig.builder,
        instructions,
      };
      receipts = markets
        .sort((a, b) => b.record.committedTs.toNumber() - a.record.committedTs.toNumber())
        .map((m) => buildReceipt(m, opts));

      const total = receipts.length;
      const passedCount = receipts.filter((r) => r.failing.length === 0).length;
      const failedCount = total - passedCount;
      const settledCount = receipts.filter((r) => r.phase === "settled").length;
      const voidedCount = receipts.filter((r) => r.phase === "voided").length;
      const openCount = total - settledCount - voidedCount;

      summaryMount.replaceChildren(
        h(
          "div",
          { class: "folio rise" },
          h(
            "div",
            { class: "spread", style: "align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px" },
            h("div", {}, h("div", { class: "eyebrow", style: "margin:0" }, "Browser-wide client-side audit"), h("div", { class: "small muted" }, `Recomputed directly from Solana devnet via buildReceipt() — zero backend API`)),
            failedCount === 0
              ? folioStamp(`ALL ${passedCount}/${total} PASS`, "ok", true)
              : folioStamp(`${failedCount} FAILED`, "bad", true),
          ),
          h(
            "div",
            { class: "grid c4", id: "audit-totals" },
            h("div", { class: "tile" }, h("div", { class: "eyebrow" }, "Total markets"), h("div", { class: "stat-n", id: "audit-total" }, String(total)), h("div", { class: "small muted" }, `${settledCount} settled · ${voidedCount} voided · ${openCount} open`)),
            h("div", { class: "tile" }, h("div", { class: "eyebrow" }, "Receipts passed"), h("div", { class: "stat-n ok", id: "audit-passed" }, String(passedCount)), h("div", { class: "small muted" }, "Every check passed")),
            h("div", { class: "tile" }, h("div", { class: "eyebrow" }, "Receipts failed"), h("div", { class: `stat-n ${failedCount === 0 ? "ok" : "bad"}`, id: "audit-failed" }, String(failedCount)), h("div", { class: "small muted" }, "Mismatches or authority failures")),
            h("div", { class: "tile" }, h("div", { class: "eyebrow" }, "Upgrade authority"), h("div", { class: `stat-n ${upgradeAuthority === null ? "ok" : "bad"}`, style: "font-size:24px" }, upgradeAuthority === null ? "NONE" : upgradeAuthority.slice(0, 8) + "…"), h("div", { class: "small muted" }, upgradeAuthority === null ? "Permanently frozen" : "Upgradeable")),
          ),
          h(
            "div",
            { class: "row", style: "margin-top:14px" },
            h("button", { class: "btn small secondary", type: "button", onclick: runAudit }, "Re-audit all from devnet"),
            h(
              "button",
              {
                class: "btn small ghost",
                type: "button",
                onclick: () => {
                  const payload = {
                    auditedAt: new Date(now * 1000).toISOString(),
                    upgradeAuthority,
                    totals: { total, passed: passedCount, failed: failedCount, settled: settledCount, voided: voidedCount, open: openCount },
                    markets: receipts.map((r) => ({
                      market: r.market,
                      name: r.name,
                      flow: r.flow,
                      phase: r.phase,
                      outcome: r.settled?.outcome ?? (r.voided ? "VOID" : null),
                      pass: r.failing.length === 0,
                      checksPassed: r.checks.filter((c) => c.ok).length,
                      checksTotal: r.checks.length,
                      failing: r.failing,
                    })),
                  };
                  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
                  const a = h("a", { href: URL.createObjectURL(blob), download: "resolution-receipts-audit.json" });
                  a.click();
                },
              },
              "Download audit JSON",
            ),
          ),
        ),
      );
      renderTable();
    } catch (e) {
      summaryMount.replaceChildren(h("div", { class: "callout bad" }, humanError(e, "Could not run browser-wide audit from Solana devnet")));
      tableMount.replaceChildren();
    }
  }

  root.append(
    h("p", { class: "eyebrow" }, "Full on-chain recomputation · Same logic as CLI"),
    h("h1", {}, "Audit ", h("em", {}, "every market"), " in your browser"),
    h(
      "p",
      { class: "lead" },
      "Fetches every Resolution Trust ",
      h("code", {}, "Record"),
      ", ",
      h("code", {}, "Evidence"),
      ", ",
      h("code", {}, "pm_amm"),
      " account, and ",
      h("code", {}, "ProgramData"),
      " account directly from Solana devnet and runs ",
      h("code", {}, "buildReceipt()"),
      " locally — no wallet and no server API required.",
    ),
    summaryMount,
    filterBar,
    tableMount,
  );

  await runAudit();
}
