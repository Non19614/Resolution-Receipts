import { getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { MUSDC_MINT, PM_AMM_FAUCET, PYTH_FEEDS, type PythFeedInfo } from "../../../src/constants";
import { readPythAccount } from "../../../src/pyth";
import { rulesHash, rulesText, sourcesHash, strikeString, type PriceRuleParams } from "../../../src/rules";
import { createMarket } from "../../../src/tx";
import { assetIcon } from "../assetIcons";
import { h, iso, nowSecs } from "../dom";
import { faucetFallbackBox, requestFaucetClaim } from "../faucetUi";
import { navigate, toast } from "../main";
import { airdrop, throwawayWallet } from "../wallet";
import { conn, onPageWalletChange, setWallet, wallet, walletProvider } from "../state";
import { FEATURED_SETTLED_RECEIPT, FEATURED_VOIDED_RECEIPT, folioStamp, humanError, lifecycleStepper, skeletonCard } from "../ui";

const MIN_MINUTES = 6; // pm-AMM markets last at least 300 s; one more minute covers rounding up to the minute

export async function renderCreate(root: HTMLElement) {
  let feed: PythFeedInfo = PYTH_FEEDS[0];
  let spot: number | null = null;
  let spotAge: number | null = null;

  const assetSelect = h("select", { id: "asset" }, ...PYTH_FEEDS.map((f) => h("option", { value: f.id }, f.label)));
  const spotLine = h("div", { id: "spot-line" }, skeletonCard("Reading live devnet Pyth price…", 1));
  const thresholdPreset = h(
    "select",
    { id: "threshold-preset" },
    ...[
      ["0", "At the current price"],
      ["1", "1% above the current price"],
      ["2", "2% above"],
      ["-1", "1% below"],
      ["-2", "2% below"],
      ["custom", "A price I type…"],
    ].map(([v, t]) => h("option", { value: v }, t)),
  );
  const thresholdCustom = h("input", { id: "threshold-custom", type: "number", step: "0.01", placeholder: "e.g. 60.00", style: "display:none;margin-top:8px" });
  const datePreset = h(
    "select",
    { id: "date-preset" },
    ...[
      ["10", "In 10 minutes"],
      ["60", "In 1 hour"],
      ["360", "In 6 hours"],
      ["1440", "In 24 hours"],
      ["custom", "A date and time I pick (UTC)…"],
    ].map(([v, t]) => h("option", { value: v }, t)),
  );
  const dateCustom = h("input", { id: "date-custom", type: "datetime-local", style: "display:none;margin-top:8px" });
  const seed = h("input", { id: "seed", type: "number", min: "0", value: "20" });
  const win = h("input", { id: "window", type: "number", min: "10", max: "3600", value: String(feed.defaultWindowSecs) });
  const conf = h("input", { id: "conf", type: "number", min: "1", max: "1000", value: "100" });
  const open = h("input", { id: "open-price", type: "number", min: "1", max: "99", value: "50" });
  const preview = h("div", { id: "preview" });
  const status = h("div", { id: "status" });
  const fund = h("div", { id: "fund" });
  const createBtn = h("button", { class: "btn big", id: "create-btn", type: "button" }, "Commit rule & create market");

  function rule(): { rule?: PriceRuleParams; error?: string } {
    if (spot === null) return { error: `No live ${feed.name} price could be read from devnet right now.` };
    const pct = thresholdPreset.value;
    const strike = pct === "custom" ? Number(thresholdCustom.value) : spot * (1 + Number(pct) / 100);
    if (!(strike > 0)) return { error: "Enter a strike price above zero." };
    let endTs: number;
    if (datePreset.value === "custom") {
      const t = Date.parse(dateCustom.value + "Z");
      if (Number.isNaN(t)) return { error: "Pick a valid UTC date and time." };
      endTs = Math.ceil(t / 1000 / 60) * 60;
    } else {
      endTs = Math.ceil((nowSecs() + Number(datePreset.value) * 60 + 60) / 60) * 60;
    }
    if (endTs < nowSecs() + MIN_MINUTES * 60) {
      return { error: `The event must be at least ${MIN_MINUTES} minutes away (pm-AMM markets last at least 5 minutes).` };
    }
    const w = Number(win.value), c = Number(conf.value);
    if (!(w >= 10 && w <= 3600)) return { error: "The settlement window must be 10 to 3600 seconds." };
    if (!(c >= 1 && c <= 1000)) return { error: "The confidence limit must be 1 to 1000 bps." };
    const scale = 10 ** -feed.strikeExpo;
    return {
      rule: {
        feedId: feed.id,
        feedName: feed.name,
        strike: BigInt(Math.round(strike * scale)),
        strikeExpo: feed.strikeExpo,
        endTs,
        windowSecs: w,
        maxConfBps: c,
      },
    };
  }

  function refresh() {
    thresholdCustom.style.display = thresholdPreset.value === "custom" ? "" : "none";
    dateCustom.style.display = datePreset.value === "custom" ? "" : "none";
    thresholdCustom.step = feed.strikeExpo <= -4 ? "0.0001" : "0.01";
    const { rule: r, error } = rule();
    preview.replaceChildren(
      ...(r
        ? [
            h(
              "div",
              { class: "folio rise", style: "margin-top:0" },
              h("div", { class: "spread", style: "align-items:center;margin-bottom:8px" },
                h("span", { class: "eyebrow", style: "margin:0" }, "Rule-hash seal preview"),
                folioStamp("SEALED · PRE-EVENT", "brand", true),
              ),
              h("div", { style: "font:500 20px/1.25 var(--rt-serif);margin-bottom:10px" }, `Will ${r.feedName} be above $${strikeString(r.strike, r.strikeExpo)} at ${iso(r.endTs)}?`),
              h("pre", { id: "rules-text" }, rulesText(r, 2)),
              h("hr", { class: "folio-tear" }),
              h("dl", { class: "kv" },
                h("dt", {}, "Rules SHA-256"),
                h("dd", {}, h("code", { id: "rules-hash", class: "hash-seal" }, rulesHash(r, 2).toString("hex"))),
                h("dt", {}, "Sources SHA-256"),
                h("dd", {}, h("code", { id: "sources-hash", class: "hash-seal" }, sourcesHash(r, 2).toString("hex"))),
              ),
              h("p", { class: "small muted", style: "margin:10px 0 0" }, "Both SHA-256 hashes lock on Solana before the event and recompute independently on the receipt page."),
            ),
          ]
        : [h("div", { class: "callout" }, error)]),
    );
  }

  async function loadSpot() {
    spot = null;
    spotAge = null;
    spotLine.replaceChildren(skeletonCard(`Reading live devnet ${feed.name} price from Pyth…`, 1));
    refresh();
    try {
      const px = await readPythAccount(conn, feed.pushAccount);
      spot = Number(px.price) * 10 ** px.expo;
      spotAge = Math.max(0, nowSecs() - px.publishTime);
      const dec = feed.strikeExpo <= -4 ? 4 : 2;
      const stale = spotAge > 300;
      spotLine.replaceChildren(
        h(
          "div",
          { class: "card spread rise", style: "margin:14px 0;padding:16px 20px;align-items:center" },
          h("div", { class: "row", style: "gap:12px" },
            assetIcon(feed.name, 34),
            h("div", {},
              h("div", { class: "small muted mono" }, `Live devnet ${feed.name} (Pyth)`),
              h("div", { class: "stat-n", style: "font-size:26px;margin-top:2px" }, `$${spot.toFixed(dec)}`),
            ),
          ),
          h("span", { class: `badge ${stale ? "warn" : "stated"}` }, stale ? `slow feed · ${Math.round(spotAge / 60)}m ago` : `updated ${spotAge}s ago`),
        ),
        ...(stale
          ? [
              h(
                "div",
                { class: "callout" },
                h("strong", {}, "Slow devnet feed: "),
                `${feed.name} last pushed ${Math.round(spotAge / 60)} min ago on devnet. Default window widened to ${feed.defaultWindowSecs}s; SOL/USD, BTC/USD, and ETH/USD push every ~30–90s.`,
              ),
            ]
          : []),
      );
    } catch (e) {
      spotLine.replaceChildren(h("div", { class: "callout bad" }, humanError(e, `Could not read the live devnet ${feed.name} price`)));
    }
    refresh();
  }

  const assetChipGrid = h("div", { class: "asset-chip-grid", role: "group", "aria-label": "Choose crypto asset feed" });
  function renderAssetChips() {
    assetChipGrid.replaceChildren(
      ...PYTH_FEEDS.map((f) =>
        h(
          "button",
          {
            class: "asset-chip",
            type: "button",
            "aria-pressed": f.id === feed.id ? "true" : "false",
            onclick: () => {
              if (feed.id === f.id) return;
              feed = f;
              assetSelect.value = f.id;
              win.value = String(feed.defaultWindowSecs);
              renderAssetChips();
              loadSpot();
            },
          },
          assetIcon(f.name, 22),
          h("span", {}, f.label),
        ),
      ),
    );
  }
  renderAssetChips();

  assetSelect.addEventListener("change", () => {
    const next = PYTH_FEEDS.find((f) => f.id === assetSelect.value);
    if (!next) return;
    feed = next;
    win.value = String(feed.defaultWindowSecs);
    renderAssetChips();
    loadSpot();
  });
  [thresholdPreset, thresholdCustom, datePreset, dateCustom, win, conf].forEach((el) => el.addEventListener("input", refresh));

  async function refreshFund() {
    const w = wallet.current;
    if (!w) {
      fund.replaceChildren(
        h(
          "div",
          { class: "card rise" },
          h("h3", {}, "Funding on Solana devnet"),
          h("p", { class: "small muted", style: "margin:4px 0 8px" }, "1. Connect Phantom or Solflare (Solana Devnet), or use a browser-local throwaway wallet."),
          h("p", { class: "small muted", style: "margin:0 0 8px" }, "2. Need devnet SOL for rent & fees (~0.04 SOL)? Use the retry airdrop after connecting, or ", h("a", { href: "https://faucet.solana.com/", target: "_blank", rel: "noreferrer" }, "faucet.solana.com ↗"), "."),
          h("p", { class: "small muted", style: "margin:0 0 12px" }, "3. Test USDC (", h("code", {}, "mUSDC"), ") tops up automatically from the pm-AMM faucet when you create or trade."),
          h("div", { class: "row" },
            h("button", { class: "btn small secondary", type: "button", onclick: () => setWallet(throwawayWallet()) }, "Use throwaway devnet wallet"),
            h("a", { class: "btn small ghost", href: "https://faucet.solana.com/", target: "_blank", rel: "noreferrer" }, "Solana faucet ↗"),
          ),
        ),
      );
      return;
    }
    let sol = "?", usdc = "0";
    try { sol = ((await conn.getBalance(w.publicKey)) / 1e9).toFixed(3); } catch { /* ignore */ }
    try { usdc = (Number((await getAccount(conn, getAssociatedTokenAddressSync(MUSDC_MINT, w.publicKey))).amount) / 1e6).toFixed(2); } catch { /* no account yet */ }
    const faucetNote = h("div", { id: "create-faucet-note" });
    fund.replaceChildren(
      h(
        "div",
        { class: "card rise" },
        h("div", { class: "spread" },
          h("div", {},
            h("div", { class: "small muted mono" }, `Connected · ${w.label}`),
            h("div", { class: "row", style: "margin-top:6px" },
              h("span", {}, "Devnet SOL ", h("strong", { id: "bal-sol", class: "mono" }, sol)),
              h("span", { class: "muted" }, "·"),
              h("span", {}, "Test USDC ", h("strong", { id: "bal-usdc", class: "mono" }, usdc)),
            ),
          ),
          h("div", { class: "row" },
            h("button", {
              class: "btn small",
              id: "rt-faucet-btn",
              type: "button",
              onclick: async () => {
                faucetNote.replaceChildren(h("p", { class: "small muted", style: "margin:8px 0 0" }, "Requesting 0.08 SOL + 25 mUSDC from devnet faucet…"));
                try {
                  const res = await requestFaucetClaim(w.publicKey.toBase58());
                  if (res.ok) {
                    const msg = res.data.alreadyFunded
                      ? String(res.data.message ?? "Wallet already funded.")
                      : `Sent 0.08 SOL + 25 mUSDC (tx ${String(res.data.tx ?? "").slice(0, 10)}…)`;
                    toast(msg, 6000);
                    faucetNote.replaceChildren();
                    setTimeout(refreshFund, 2000);
                  } else {
                    const err = String(res.data.error ?? `HTTP ${res.statusCode}`);
                    faucetNote.replaceChildren(faucetFallbackBox(err));
                  }
                } catch {
                  faucetNote.replaceChildren(faucetFallbackBox("Could not reach /api/faucet."));
                }
              },
            }, "Get 0.08 SOL + 25 mUSDC"),
            h("button", {
              class: "btn small secondary",
              type: "button",
              onclick: async () => {
                try { const res = await airdrop(conn, w.publicKey, 1, (m) => toast(m, 3000)); toast(`${res.sol} devnet SOL arrived`); }
                catch (e) { toast(humanError(e), 9000); }
                refreshFund();
              },
            }, "Airdrop SOL"),
            h("a", { class: "btn small ghost", href: "https://faucet.solana.com/", target: "_blank", rel: "noreferrer" }, "Solana faucet ↗"),
            h("button", {
              class: "btn small secondary",
              type: "button",
              onclick: async () => {
                try {
                  const r = await fetch(PM_AMM_FAUCET, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: w.publicKey.toBase58() }) });
                  toast(r.ok ? "1,000 test USDC sent" : "Faucet returned: " + (await r.text()).slice(0, 120));
                } catch (e) { toast(humanError(e, "mUSDC faucet unreachable")); }
                setTimeout(refreshFund, 2500);
              },
            }, "pm-AMM mUSDC"),
          ),
        ),
        faucetNote,
        h("p", { class: "small muted", style: "margin:10px 0 0" }, "Devnet SOL pays transaction/rent fees (~0.065 SOL per new market); test mUSDC is devnet mock collateral."),
      ),
    );
  }
  onPageWalletChange(refreshFund);

  createBtn.addEventListener("click", async () => {
    const w = wallet.current;
    if (!w) { toast("Connect Phantom, Solflare, or a throwaway wallet first (top right)."); return; }
    const { rule: r, error } = rule();
    if (!r) { toast(error!); return; }
    createBtn.disabled = true;
    status.replaceChildren(skeletonCard("Preparing on-chain commitment transactions…", 1));
    try {
      const out = await createMarket(
        walletProvider(w),
        r,
        Math.round(Number(open.value) * 100),
        Number(seed.value),
        (_s, detail) => status.replaceChildren(h("div", { class: "callout ok" }, detail)),
      );
      toast("Market committed on devnet. Opening market folio…");
      navigate(`/market/${out.pmMarket.toBase58()}`);
    } catch (e) {
      status.replaceChildren(h("div", { class: "callout bad" }, humanError(e, "Could not create the market")));
      createBtn.disabled = false;
    }
  });

  root.append(
    h("p", { class: "eyebrow" }, "Step 01 of 04 · Rule Commitment"),
    h("h1", {}, "Create a ", h("em", {}, "self-settling"), " market"),
    h("p", { class: "lead" }, "Pick a Pyth template. The exact rules text and SHA-256 hashes are sealed in preview before your wallet signs anything."),
    lifecycleStepper("committed"),
    h(
      "div",
      { class: "callout neutral" },
      h("strong", {}, "No devnet SOL? Try the no-funds path: "),
      "inspect a ",
      h("a", { href: `/receipt/${FEATURED_SETTLED_RECEIPT}`, "data-link": true }, "settled Solflare receipt"),
      ", a ",
      h("a", { href: `/receipt/${FEATURED_VOIDED_RECEIPT}`, "data-link": true }, "voided LP-return receipt"),
      ", the ",
      h("a", { href: "/bench", "data-link": true }, "103-variant bench"),
      ", or ",
      h("a", { href: "/status", "data-link": true }, "keeper status"),
      ".",
    ),
    spotLine,
    h(
      "div",
      { class: "grid c2" },
      h(
        "div",
        {},
        h(
          "div",
          { class: "card rise", style: "margin-top:0" },
          h("h3", {}, "Market template"),
          h("label", { for: "asset" }, "Asset (Pyth devnet push feed)"),
          assetChipGrid,
          assetSelect,
          h("label", { for: "threshold-preset" }, "Question: will it be above…"),
          thresholdPreset,
          thresholdCustom,
          h("label", { for: "date-preset" }, "…at (UTC event time)"),
          datePreset,
          dateCustom,
          h(
            "details",
            {},
            h("summary", {}, "Settings you can leave alone"),
            h("label", { for: "seed" }, "Liquidity you add (test USDC)"),
            seed,
            h("label", { for: "open-price" }, "Opening YES price (%)"),
            open,
            h("label", { for: "window" }, "Settlement window after the event (seconds)"),
            win,
            h("label", { for: "conf" }, "Widest allowed Pyth confidence (bps of price)"),
            conf,
          ),
          h("div", { class: "row", style: "margin-top:18px" }, createBtn, h("span", { class: "small muted" }, "Up to 3 devnet approvals.")),
          status,
        ),
        fund,
      ),
      preview,
    ),
  );
  loadSpot();
  refreshFund();
}
