import { getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { MUSDC_MINT, PM_AMM_FAUCET, SOL_USD_FEED_ID, SOL_USD_PUSH } from "../../../src/constants";
import { readPythAccount } from "../../../src/pyth";
import { marketName, rulesHash, rulesText, sourcesHash, strikeString, type PriceRuleParams } from "../../../src/rules";
import { createMarket } from "../../../src/tx";
import { h, iso, nowSecs } from "../dom";
import { navigate, toast } from "../main";
import { airdrop } from "../wallet";
import { conn, onPageWalletChange, setWallet, wallet, walletProvider } from "../state";
import { throwawayWallet } from "../wallet";

const MIN_MINUTES = 6; // pm-AMM markets last at least 300 s; one more minute covers rounding up to the minute

export async function renderCreate(root: HTMLElement) {
  let spot: number | null = null;
  try { const px = await readPythAccount(conn, SOL_USD_PUSH); spot = Number(px.price) * 10 ** px.expo; } catch { /* shown below */ }

  const thresholdPreset = h("select", { id: "threshold-preset" },
    ...[["0", "At the current price"], ["1", "1% above the current price"], ["2", "2% above"], ["-1", "1% below"], ["-2", "2% below"], ["custom", "A price I type…"]].map(([v, t]) => h("option", { value: v }, t)));
  const thresholdCustom = h("input", { id: "threshold-custom", type: "number", step: "0.01", placeholder: "e.g. 60.00", style: "display:none" });
  const datePreset = h("select", { id: "date-preset" },
    ...[["10", "In 10 minutes"], ["60", "In 1 hour"], ["360", "In 6 hours"], ["1440", "In 24 hours"], ["custom", "A date and time I pick (UTC)…"]].map(([v, t]) => h("option", { value: v }, t)));
  const dateCustom = h("input", { id: "date-custom", type: "datetime-local", style: "display:none" });
  const seed = h("input", { id: "seed", type: "number", min: "0", value: "20" });
  const win = h("input", { id: "window", type: "number", min: "10", max: "3600", value: "300" });
  const conf = h("input", { id: "conf", type: "number", min: "1", max: "1000", value: "100" });
  const open = h("input", { id: "open-price", type: "number", min: "1", max: "99", value: "50" });
  const preview = h("div", { id: "preview" });
  const status = h("div", { id: "status" });
  const fund = h("div", { id: "fund" });
  const createBtn = h("button", { class: "btn big", id: "create-btn", type: "button" }, "Create the market");

  function rule(): { rule?: PriceRuleParams; error?: string } {
    if (spot === null) return { error: "No live SOL/USD price could be read from devnet right now." };
    const pct = thresholdPreset.value;
    const strike = pct === "custom" ? Number(thresholdCustom.value) : spot * (1 + Number(pct) / 100);
    if (!(strike > 0)) return { error: "Enter a price above zero." };
    let endTs: number;
    if (datePreset.value === "custom") { const t = Date.parse(dateCustom.value + "Z"); if (Number.isNaN(t)) return { error: "Pick a date and time." }; endTs = Math.ceil(t / 1000 / 60) * 60; }
    else endTs = Math.ceil((nowSecs() + Number(datePreset.value) * 60 + 60) / 60) * 60;
    if (endTs < nowSecs() + MIN_MINUTES * 60) return { error: `The event must be at least ${MIN_MINUTES} minutes away (pm-AMM markets last at least 5 minutes).` };
    const w = Number(win.value), c = Number(conf.value);
    if (!(w >= 10 && w <= 3600)) return { error: "The settlement window must be 10 to 3600 seconds." };
    if (!(c >= 1 && c <= 1000)) return { error: "The confidence limit must be 1 to 1000 bps." };
    return { rule: { feedId: SOL_USD_FEED_ID, feedName: "SOL/USD", strike: BigInt(Math.round(strike * 100)), strikeExpo: -2, endTs, windowSecs: w, maxConfBps: c } };
  }

  function refresh() {
    thresholdCustom.style.display = thresholdPreset.value === "custom" ? "" : "none";
    dateCustom.style.display = datePreset.value === "custom" ? "" : "none";
    const { rule: r, error } = rule();
    preview.replaceChildren(...(r ? [
      h("h3", {}, "What will be locked on-chain"),
      h("p", {}, h("strong", {}, `Will SOL/USD be above $${strikeString(r.strike, r.strikeExpo)} at ${iso(r.endTs)}?`)),
      h("pre", { id: "rules-text" }, rulesText(r, 2)),
      h("p", { class: "small" }, "Rules hash ", h("code", { id: "rules-hash" }, rulesHash(r, 2).toString("hex")), h("br"), "Sources hash ", h("code", { id: "sources-hash" }, sourcesHash(r, 2).toString("hex"))),
      h("p", { class: "small muted" }, "You can recompute both hashes later from the chain: they are rebuilt from the rule parameters that get stored."),
    ] : [h("div", { class: "callout" }, error)]));
  }
  [thresholdPreset, thresholdCustom, datePreset, dateCustom, win, conf].forEach((el) => el.addEventListener("input", refresh));

  async function refreshFund() {
    const w = wallet.current;
    if (!w) { fund.replaceChildren(h("p", { class: "small muted" }, "Connect Solflare to create a market. You need devnet SOL for fees and test USDC for liquidity.")); return; }
    let sol = "?", usdc = "0";
    try { sol = ((await conn.getBalance(w.publicKey)) / 1e9).toFixed(3); } catch { /* ignore */ }
    try { usdc = (Number((await getAccount(conn, getAssociatedTokenAddressSync(MUSDC_MINT, w.publicKey))).amount) / 1e6).toFixed(2); } catch { /* no account yet */ }
    fund.replaceChildren(h("div", { class: "card" }, h("div", { class: "row" },
      h("span", {}, "Devnet SOL ", h("strong", { id: "bal-sol" }, sol)), h("span", {}, "Test USDC ", h("strong", { id: "bal-usdc" }, usdc)),
      h("button", { class: "btn small ghost", type: "button", onclick: async () => { try { await airdrop(conn, w.publicKey, 1); toast("1 devnet SOL arrived"); } catch (e) { toast("Airdrop failed (devnet limits it): " + (e as Error).message); } refreshFund(); } }, "Get 1 devnet SOL"),
      h("button", { class: "btn small ghost", type: "button", onclick: async () => { try { const r = await fetch(PM_AMM_FAUCET, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: w.publicKey.toBase58() }) }); toast(r.ok ? "1,000 test USDC sent" : "The faucet said: " + (await r.text()).slice(0, 120)); } catch (e) { toast("Faucet unreachable: " + (e as Error).message); } setTimeout(refreshFund, 2500); } }, "Get 1,000 test USDC"))));
  }
  onPageWalletChange(refreshFund);

  createBtn.addEventListener("click", async () => {
    const w = wallet.current;
    if (!w) { toast("Connect Solflare first (top right)."); return; }
    const { rule: r, error } = rule();
    if (!r) { toast(error!); return; }
    createBtn.disabled = true;
    status.replaceChildren(h("p", { class: "muted" }, "Starting…"));
    try {
      const out = await createMarket(walletProvider(w), r, Math.round(Number(open.value) * 100), Number(seed.value), (_s, detail) => status.replaceChildren(h("div", { class: "callout ok" }, detail)));
      toast("Market created. Opening it…");
      navigate(`/market/${out.pmMarket.toBase58()}`);
    } catch (e) {
      status.replaceChildren(h("div", { class: "callout bad" }, "Could not create the market: " + ((e as Error).message || String(e)).slice(0, 300)));
      createBtn.disabled = false;
    }
  });

  root.append(
    h("h1", {}, "Create a market"),
    h("p", { class: "lead" }, "Pick a template. Nothing is signed until you press Create, and the exact rules and their hashes are shown first."),
    spot === null ? h("div", { class: "callout bad" }, "Could not read the live devnet SOL/USD price.") : h("p", { class: "small muted" }, `Live devnet SOL/USD from Pyth: $${spot.toFixed(4)}`),
    h("div", { class: "card" },
      h("label", {}, "Asset"),
      h("select", { id: "asset" }, h("option", {}, "SOL/USD"), h("option", { disabled: true }, "BTC/USD (no fresh devnet price feed)"), h("option", { disabled: true }, "ETH/USD (no fresh devnet price feed)")),
      h("label", {}, "Question: will it be above…"), thresholdPreset, thresholdCustom,
      h("label", {}, "…at (the event time)"), datePreset, dateCustom,
      h("details", {}, h("summary", {}, "Settings you can leave alone"),
        h("label", {}, "Liquidity you add (test USDC)"), seed, h("label", {}, "Opening YES price (%)"), open,
        h("label", {}, "Settlement window after the event (seconds)"), win, h("label", {}, "Widest allowed Pyth confidence (bps of price)"), conf)),
    preview, fund,
    h("div", { class: "row", style: "margin:14px 0" }, createBtn, h("span", { class: "small muted" }, "You will be asked to approve up to 3 transactions.")), status,
    ...(wallet.current ? [] : [h("div", { class: "small muted" }, "No Solflare? You can use a ", h("button", { class: "btn small ghost", type: "button", onclick: () => setWallet(throwawayWallet()) }, "throwaway devnet wallet"), " kept in this browser.")]),
  );
  refresh(); refreshFund();
}
