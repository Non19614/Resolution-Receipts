import { BN } from "@anchor-lang/core";
import { deriveNoMint, deriveYesMint, estimateSwapOutput, priceFromReserves } from "@pm-amm/sdk";
import { getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { MUSDC_MINT, PM_AMM_FAUCET, PM_AMM_ID, feedById } from "../../../src/constants";
import { decide, type KeeperMarket } from "../../../src/keeper";
import { readPythAccount } from "../../../src/pyth";
import { buildReceipt } from "../../../src/receipt";
import { buildBuyTicket, buildSellTicket, type PoolReserves } from "../../../src/ticket";
import { accruedReserves, ensureMusdc, estimateSellOutput, finalizeMarket, pmClient, resolveMarket, returnVoidedLiquidity, submitEvidence, voidMarket } from "../../../src/tx";
import { assetIcon, solanaNetworkPill } from "../assetIcons";
import { createMarketChart } from "../chart";
import { copyButton, h, iso, nowSecs } from "../dom";
import { faucetFallbackBox, requestFaucetClaim } from "../faucetUi";
import { toast } from "../main";
import { chainSnapshot, conn, onPageWalletChange, receiptContext, wallet, walletProvider } from "../state";
import { emptyState, folioStamp, humanError, lifecycleStepper, shareIcon, skeletonCard, stageFromReceipt } from "../ui";
import { airdrop } from "../wallet";
import { explorer, factsTable, phaseBadge, shareUrl } from "./common";

export async function renderMarket(root: HTMLElement, addr: string) {
  root.append(
    h("p", { class: "eyebrow" }, "Solana devnet · PREDICT pm-AMM"),
    h("h1", {}, "Market"),
    skeletonCard("Reading on-chain market record and pm-AMM reserves from Solana devnet…", 3),
  );
  const snap = await chainSnapshot(true);
  const m = snap.markets.find((x) => x.pmMarket.toBase58() === addr);
  root.replaceChildren();
  if (!m) {
    root.append(
      h("h1", {}, "Market not found"),
      emptyState(
        "Not a Resolution Trust market",
        `No Resolution Trust record exists for ${addr} on Solana devnet. If you just created it, wait a few seconds and reload.`,
        h("a", { class: "btn", href: "/", "data-link": true }, "Back to markets"),
      ),
    );
    return;
  }
  const r = buildReceipt(m, receiptContext(snap.upgrade));
  const link = shareUrl(`/market/${addr}`), rlink = shareUrl(`/receipt/${addr}`);
  const feedInfo = feedById(r.rule.feedId);
  const yesMint = deriveYesMint(PM_AMM_ID, m.pmMarket);
  const noMint = deriveNoMint(PM_AMM_ID, m.pmMarket);

  const stamp =
    r.phase === "settled"
      ? folioStamp(`SETTLED · ${r.settled!.outcome}`, "ok", true)
      : r.phase === "voided"
        ? folioStamp("VOIDED", "warn", true)
        : r.phase === "stuck"
          ? folioStamp("AWAITING VOID", "bad", true)
          : null;

  const shareBtn = h(
    "button",
    {
      class: "btn small secondary",
      id: "share-market-btn",
      type: "button",
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(link);
        } catch {
          const tmp = h("input", { value: link }) as HTMLInputElement;
          document.body.append(tmp);
          tmp.select();
          document.execCommand("copy");
          tmp.remove();
        }
        shareBtn.replaceChildren(shareIcon(14), "Copied!");
        toast("Market link copied — unfurls in Telegram, Discord, and X");
        setTimeout(() => shareBtn.replaceChildren(shareIcon(14), "Share"), 1600);
      },
    },
    shareIcon(14),
    "Share",
  );

  const chart = createMarketChart({
    rule: r.rule,
    settledPrice: r.settled ? Number(r.settled.price) : null,
    settledOutcome: r.settled ? r.settled.outcome : null,
    settledPublishTime: r.settled ? r.settled.publishTime : null,
    isVoided: r.phase === "voided",
  });

  root.append(
    h("div", { class: "row", style: "gap:8px;margin-bottom:8px" },
      solanaNetworkPill(),
      h("span", { class: "web3-pill" }, assetIcon(r.rule.feedName, 16), r.rule.feedName),
      h("span", { class: "small muted mono" }, r.flow === "earliest-wins" ? "Earliest-wins oracle rule" : "Legacy rule"),
    ),
    h("div", { class: "spread" },
      h("div", { class: "row", style: "gap:12px;align-items:flex-start;flex-wrap:nowrap" },
        assetIcon(r.rule.feedName, 36),
        h("div", {},
          h("h1", { style: "margin-bottom:6px" }, r.name),
          h("p", { class: "lead", id: "phase-text", style: "margin-bottom:0" }, r.phaseText),
        ),
      ),
      h("div", { class: "row" }, stamp, phaseBadge(r), shareBtn, h("a", { class: "btn small ghost", href: `/receipt/${addr}`, "data-link": true }, "Open receipt")),
    ),
    lifecycleStepper(stageFromReceipt(r, false), { receiptVerified: r.failing.length === 0 }),
    chart.el,

    h(
      "div",
      { class: "card rise" },
      h("div", { class: "spread" },
        h("div", {},
          h("div", { class: "folio-serial" }, `MARKET RECORD · ${addr.slice(0, 8)}…${addr.slice(-6)}`),
          h("h3", { style: "margin:0" }, "Shareable market & audit links"),
        ),
        h("a", { class: "small", href: explorer(addr), target: "_blank", rel: "noreferrer" }, "View on Solana Explorer ↗"),
      ),
      h("div", { class: "row", style: "margin-top:12px" },
        h("input", { id: "share-link", value: link, readonly: true, style: "flex:1;min-width:220px" }),
        copyButton(link, "Copy link"),
      ),
      h("div", { class: "row small muted", style: "margin-top:10px" },
        "Receipt:",
        h("a", { href: `/receipt/${addr}`, "data-link": true }, `/receipt/${addr.slice(0, 8)}…`),
        copyButton(rlink, "Copy receipt URL"),
      ),
    ),
  );

  // ---- trade & position (buy, sell, claim winnings, redeem-pair)
  const priceEl = h("div", { class: "tile" }, h("div", { class: "stat-n" }, "…"), h("div", { class: "small muted" }, "Reading pm-AMM pool…"));
  const ticketBox = h("div", { class: "tile", id: "trade-ticket", style: "margin-top:12px" }, h("div", { class: "small muted" }, "Calculating live pm-AMM ticket payout…"));
  const sellTicketBox = h("div", { class: "small muted", id: "sell-ticket", style: "margin-top:8px" });
  const tradeMsg = h("div", { class: "small", id: "trade-msg", style: "margin-top:10px" });
  const amount = h("input", { id: "trade-amount", type: "number", min: "0.1", step: "0.1", value: "2" });
  const sellAmt = h("input", { id: "sell-amount", type: "number", min: "0.1", step: "0.1", value: "1" });
  const bal = h("div", { class: "small muted mono", id: "usdc-bal", style: "margin-top:10px" });
  const posBox = h("div", { id: "position-box", style: "margin-top:14px" });

  let heldYes = 0n, heldNo = 0n, marketOpen = false;
  let latestReserves: PoolReserves | null = null;

  function renderBuyTickets() {
    const usdc = Number((amount as HTMLInputElement).value);
    chart.updatePool(latestReserves, Number.isFinite(usdc) && usdc > 0 ? usdc : 0, marketOpen);
    if (!latestReserves || !marketOpen) {
      ticketBox.replaceChildren(
        h("div", { class: "folio-serial", style: "margin-bottom:4px" }, "PLAIN-LANGUAGE TICKET"),
        h("div", { class: "small muted" }, "Trading has closed for this market. Open the receipt below to verify settlement or void status."),
      );
      return;
    }
    const yesT = buildBuyTicket(r.rule, latestReserves, "yes", usdc);
    const noT = buildBuyTicket(r.rule, latestReserves, "no", usdc);
    if (!yesT || !noT) {
      ticketBox.replaceChildren(
        h("div", { class: "folio-serial", style: "margin-bottom:4px" }, "PLAIN-LANGUAGE TICKET"),
        h("div", { class: "small muted" }, "Enter an amount above 0 mUSDC to see exact YES and NO payouts from live pm-AMM reserves."),
      );
      return;
    }
    ticketBox.replaceChildren(
      h("div", { class: "folio-serial", style: "margin-bottom:6px" }, "PLAIN-LANGUAGE TICKET · LIVE PM-AMM QUOTE"),
      h("p", { class: "small", id: "ticket-yes", style: "margin:0 0 8px" }, h("strong", { style: "color:var(--rt-ok)" }, "YES ticket: "), yesT.sentence),
      h("p", { class: "small", id: "ticket-no", style: "margin:0" }, h("strong", {}, "NO ticket: "), noT.sentence),
    );
  }

  function renderSellTickets() {
    if (!latestReserves || !marketOpen || (heldYes <= 0n && heldNo <= 0n)) {
      sellTicketBox.replaceChildren();
      return;
    }
    const req = Number((sellAmt as HTMLInputElement).value);
    const lines: HTMLElement[] = [];
    if (heldYes > 0n) {
      const amt = Math.min(req, Number(heldYes) / 1e6);
      const t = buildSellTicket(r.rule, latestReserves, "yes", amt);
      if (t) lines.push(h("p", { class: "small", id: "ticket-sell-yes", style: "margin:0 0 6px" }, h("strong", {}, "Sell YES: "), t.sentence));
    }
    if (heldNo > 0n) {
      const amt = Math.min(req, Number(heldNo) / 1e6);
      const t = buildSellTicket(r.rule, latestReserves, "no", amt);
      if (t) lines.push(h("p", { class: "small", id: "ticket-sell-no", style: "margin:0" }, h("strong", {}, "Sell NO: "), t.sentence));
    }
    sellTicketBox.replaceChildren(...lines);
  }

  amount.addEventListener("input", renderBuyTickets);
  sellAmt.addEventListener("input", renderSellTickets);
  async function readBal(mint: PublicKey, owner: PublicKey): Promise<bigint> {
    try { return (await getAccount(conn, getAssociatedTokenAddressSync(mint, owner))).amount; } catch { return 0n; }
  }

  async function refreshPrice() {
    try {
      const sdk = pmClient(walletProvider(wallet.current ?? ({ publicKey: PublicKey.default, signTransaction: async (t: unknown) => t, signAllTransactions: async (t: unknown) => t } as never)));
      const st = await sdk.fetchMarket(m!.pmMarket);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const a = st as any;
      const { remaining, lEff, reserveYes, reserveNo } = accruedReserves(a, nowSecs());
      marketOpen = remaining > 0;
      latestReserves = { remaining, lEff, reserveYes, reserveNo };
      renderBuyTickets();
      if (remaining <= 0) {
        priceEl.replaceChildren(
          h("div", { class: "folio-serial", style: "margin-bottom:4px" }, "MARKET POOL"),
          h("div", { class: "stat-n", style: "margin:4px 0" }, a.resolved ? (Number(a.winningSide) === 1 ? "YES paid" : "NO paid") : r.phase === "voided" ? "VOID" : "Closed"),
          h("div", { class: "small muted" }, "Trading has ended"),
        );
      } else {
        const yes = priceFromReserves(reserveYes, reserveNo, lEff);
        priceEl.replaceChildren(
          h("div", { class: "folio-serial", style: "margin-bottom:4px" }, "PM-AMM IMPLIED PROBABILITY"),
          h("div", { class: "stat-n ok", id: "yes-price", style: "margin:4px 0" }, `${(yes * 100).toFixed(1)}%`),
          h("div", { class: "small" }, `YES ${(yes * 100).toFixed(1)}% · NO ${((1 - yes) * 100).toFixed(1)}%`),
          h("div", { class: "bar-track" }, h("span", { class: "bar-fill ok", style: `width:${(yes * 100).toFixed(1)}%` })),
          h("div", { class: "small muted", style: "margin-top:8px" }, `Opened at ${(Number(a.initialPriceBps) / 100).toFixed(0)}%`),
        );
      }
    } catch (e) {
      priceEl.replaceChildren(h("div", { class: "small" }, humanError(e, "Could not read pm-AMM price")));
    }

    if (wallet.current) {
      const owner = wallet.current.publicKey;
      const [u, y, n] = await Promise.all([readBal(MUSDC_MINT, owner), readBal(yesMint, owner), readBal(noMint, owner)]);
      heldYes = y; heldNo = n;
      bal.textContent = `Balances: ${(Number(u) / 1e6).toFixed(2)} mUSDC · ${(Number(y) / 1e6).toFixed(2)} YES · ${(Number(n) / 1e6).toFixed(2)} NO`;
      renderPosition();
    } else {
      heldYes = 0n; heldNo = 0n;
      bal.textContent = "Connect a devnet wallet (top right) to trade, sell, claim winnings, or redeem pairs.";
      posBox.replaceChildren();
    }
  }

  function renderPosition() {
    const pairs = heldYes < heldNo ? heldYes : heldNo;
    const items: HTMLElement[] = [];
    if (marketOpen && (heldYes > 0n || heldNo > 0n)) {
      items.push(
        h(
          "div",
          { class: "tile", style: "margin-top:10px" },
          h("h3", {}, "Sell shares before expiry"),
          h("label", { for: "sell-amount" }, "Shares to sell"),
          sellAmt,
          sellTicketBox,
          h("div", { class: "row", style: "margin-top:10px" },
            ...(heldYes > 0n ? [h("button", { class: "btn small", id: "sell-yes", type: "button", onclick: () => sell("yes") }, `Sell YES (${(Number(heldYes) / 1e6).toFixed(2)} held)`)] : []),
            ...(heldNo > 0n ? [h("button", { class: "btn small secondary", id: "sell-no", type: "button", onclick: () => sell("no") }, `Sell NO (${(Number(heldNo) / 1e6).toFixed(2)} held)`)] : []),
          ),
        ),
      );
    }
    if (r.phase === "settled" && (heldYes > 0n || heldNo > 0n)) {
      const winSide = r.settled!.outcome;
      const winBal = winSide === "YES" ? heldYes : heldNo;
      items.push(
        h(
          "div",
          { class: "tile", style: "margin-top:10px" },
          h("h3", {}, "Claim winnings"),
          h("p", { class: "small muted", style: "margin:0 0 10px" }, `Market resolved ${winSide}. You hold ${(Number(winBal) / 1e6).toFixed(2)} winning ${winSide} shares (1 test USDC each). Claiming burns both YES and NO shares — claiming with only losing shares burns them for 0 mUSDC.`),
          h("button", { class: "btn", id: "claim-winnings", type: "button", onclick: claimWinnings }, winBal > 0n ? `Claim ${(Number(winBal) / 1e6).toFixed(2)} test USDC` : "Burn losing shares (0 mUSDC)"),
        ),
      );
    }
    if (pairs > 0n) {
      items.push(
        h(
          "div",
          { class: "tile", style: "margin-top:10px" },
          h("h3", {}, "Redeem matched YES + NO pair"),
          h("p", { class: "small muted", style: "margin:0 0 10px" }, `You hold ${(Number(pairs) / 1e6).toFixed(4)} matched pairs. Burn 1 YES + 1 NO for 1 test USDC anytime (including voided markets).`),
          h("button", { class: "btn small secondary", id: "redeem-pair", type: "button", onclick: () => redeemPairs(pairs) }, `Redeem ${(Number(pairs) / 1e6).toFixed(4)} pairs → mUSDC`),
        ),
      );
    }
    posBox.replaceChildren(...items);
    renderSellTickets();
  }

  async function buy(side: "yes" | "no") {
    const w = wallet.current;
    if (!w) { toast("Connect Phantom, Solflare, or a throwaway wallet first (top right)."); return; }
    const usdc = Number(amount.value);
    if (!(usdc > 0)) { toast("Enter an amount above zero."); return; }
    tradeMsg.replaceChildren(h("span", { class: "muted" }, "Quoting live accrued reserves…"));
    try {
      const p = walletProvider(w), sdk = pmClient(p);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const a: any = await sdk.fetchMarket(m!.pmMarket);
      const { remaining, lEff, reserveYes, reserveNo } = accruedReserves(a, nowSecs());
      if (remaining <= 0) throw new Error("Trading has closed for this market.");
      const raw = Math.round(usdc * 1e6);
      const est = estimateSwapOutput(reserveYes, reserveNo, lEff, raw * 0.98, side);
      const minOut = Math.floor(est.output * 0.97);
      tradeMsg.textContent = `Approve the purchase in your wallet: ${usdc} test USDC for ~${(est.output / 1e6).toFixed(2)} ${side.toUpperCase()} (min ${(minOut / 1e6).toFixed(2)}).`;
      await ensureMusdc(p, usdc);
      const sig = await sdk.send.swap(m!.pmMarket, side === "yes" ? "usdcToYes" : "usdcToNo", raw, minOut);
      tradeMsg.replaceChildren(h("div", { class: "callout ok", style: "margin:0" }, "Bought. ", h("a", { href: explorer(sig, "tx"), target: "_blank", rel: "noreferrer" }, "View transaction ↗")));
      refreshPrice();
    } catch (e) {
      tradeMsg.replaceChildren(h("div", { class: "callout bad", style: "margin:0" }, humanError(e, "Could not trade")));
    }
  }

  async function sell(side: "yes" | "no") {
    const w = wallet.current;
    if (!w) { toast("Connect a wallet first (top right)."); return; }
    const shares = Number(sellAmt.value);
    if (!(shares > 0)) { toast("Enter shares to sell."); return; }
    const raw = BigInt(Math.round(shares * 1e6));
    const maxHeld = side === "yes" ? heldYes : heldNo;
    const toSell = raw > maxHeld ? maxHeld : raw;
    if (toSell <= 0n) { toast(`You do not hold any ${side.toUpperCase()} shares.`); return; }
    tradeMsg.replaceChildren(h("span", { class: "muted" }, "Quoting sale…"));
    try {
      const p = walletProvider(w), sdk = pmClient(p);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const a: any = await sdk.fetchMarket(m!.pmMarket);
      const { remaining, lEff, reserveYes, reserveNo } = accruedReserves(a, nowSecs());
      if (remaining <= 0) throw new Error("Trading has closed for this market.");
      const est = estimateSellOutput(reserveYes, reserveNo, lEff, Number(toSell), side);
      const minOut = Math.floor(est.output * 0.97);
      tradeMsg.textContent = `Approve the sale in your wallet: ${(Number(toSell) / 1e6).toFixed(2)} ${side.toUpperCase()} for ~${(est.output / 1e6).toFixed(2)} test USDC (min ${(minOut / 1e6).toFixed(2)}).`;
      const sig = await sdk.send.swap(m!.pmMarket, side === "yes" ? "yesToUsdc" : "noToUsdc", new BN(toSell.toString()), minOut);
      tradeMsg.replaceChildren(h("div", { class: "callout ok", style: "margin:0" }, "Sold. ", h("a", { href: explorer(sig, "tx"), target: "_blank", rel: "noreferrer" }, "View transaction ↗")));
      refreshPrice();
    } catch (e) {
      tradeMsg.replaceChildren(h("div", { class: "callout bad", style: "margin:0" }, humanError(e, "Could not sell")));
    }
  }

  async function claimWinnings() {
    const w = wallet.current;
    if (!w) { toast("Connect a wallet first (top right)."); return; }
    tradeMsg.textContent = "Approve claim winnings in your wallet…";
    try {
      const sig = await pmClient(walletProvider(w)).send.claimWinnings(m!.pmMarket);
      tradeMsg.replaceChildren(h("div", { class: "callout ok", style: "margin:0" }, "Claimed winnings. ", h("a", { href: explorer(sig, "tx"), target: "_blank", rel: "noreferrer" }, "View transaction ↗")));
      refreshPrice();
    } catch (e) {
      tradeMsg.replaceChildren(h("div", { class: "callout bad", style: "margin:0" }, humanError(e, "Could not claim winnings")));
    }
  }

  async function redeemPairs(pairs: bigint) {
    const w = wallet.current;
    if (!w) { toast("Connect a wallet first (top right)."); return; }
    tradeMsg.textContent = `Approve redeeming ${(Number(pairs) / 1e6).toFixed(4)} YES+NO pairs…`;
    try {
      const sig = await pmClient(walletProvider(w)).send.redeemPair(m!.pmMarket, new BN(pairs.toString()));
      tradeMsg.replaceChildren(h("div", { class: "callout ok", style: "margin:0" }, `Redeemed ${(Number(pairs) / 1e6).toFixed(4)} test USDC. `, h("a", { href: explorer(sig, "tx"), target: "_blank", rel: "noreferrer" }, "View transaction ↗")));
      refreshPrice();
    } catch (e) {
      tradeMsg.replaceChildren(h("div", { class: "callout bad", style: "margin:0" }, humanError(e, "Could not redeem pairs")));
    }
  }

  onPageWalletChange(refreshPrice);

  root.append(
    h("h2", {}, "Trade & position"),
    h(
      "div",
      { class: "folio rise" },
      h(
        "div",
        { class: "callout bad", id: "void-trade-warning", style: "margin:0 0 16px" },
        h("strong", {}, "Before your first buy — void warning: "),
        "If no valid Pyth update lands in the window and this market is voided, only LP liquidity (matched YES+NO pairs) is returned. Single-side YES or NO holders may lose their funds because the third-party pm-AMM has no single-side void refund.",
      ),
      h(
        "div",
        { class: "grid c2" },
        priceEl,
        h(
          "div",
          {},
          h("label", { for: "trade-amount", style: "margin-top:0" }, "Amount (test USDC)"),
          amount,
          h(
            "div",
            { class: "row", style: "margin-top:12px" },
            h("button", { class: "btn", id: "buy-yes", type: "button", onclick: () => buy("yes") }, "Buy YES"),
            h("button", { class: "btn secondary", id: "buy-no", type: "button", onclick: () => buy("no") }, "Buy NO"),
          ),
          h(
            "div",
            { class: "row", style: "margin-top:10px" },
            h("button", {
              class: "btn small secondary",
              id: "market-faucet-btn",
              type: "button",
              onclick: async () => {
                const w = wallet.current;
                if (!w) return toast("Connect a wallet first.");
                tradeMsg.replaceChildren(h("p", { class: "small muted" }, "Requesting 0.08 SOL + 25 mUSDC from devnet faucet…"));
                try {
                  const res = await requestFaucetClaim(w.publicKey.toBase58());
                  if (res.ok) {
                    const msg = res.data.alreadyFunded
                      ? String(res.data.message ?? "Wallet already funded.")
                      : `Sent 0.08 SOL + 25 mUSDC (tx ${String(res.data.tx ?? "").slice(0, 10)}…)`;
                    toast(msg, 6000);
                    tradeMsg.replaceChildren();
                    setTimeout(refreshPrice, 2000);
                  } else {
                    tradeMsg.replaceChildren(faucetFallbackBox(String(res.data.error ?? `HTTP ${res.statusCode}`)));
                  }
                } catch {
                  tradeMsg.replaceChildren(faucetFallbackBox("Could not reach /api/faucet."));
                }
              },
            }, "Get 0.08 SOL + 25 mUSDC"),
            h("button", {
              class: "btn small ghost",
              type: "button",
              onclick: async () => {
                const w = wallet.current;
                if (!w) return toast("Connect a wallet first.");
                try {
                  const res = await fetch(PM_AMM_FAUCET, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: w.publicKey.toBase58() }) });
                  toast(res.ok ? "1,000 test USDC sent" : "Faucet returned: " + (await res.text()).slice(0, 100));
                } catch (e) { toast(humanError(e, "mUSDC faucet unreachable")); }
                setTimeout(refreshPrice, 2500);
              },
            }, "pm-AMM mUSDC"),
            h("button", {
              class: "btn small ghost",
              type: "button",
              onclick: async () => {
                const w = wallet.current;
                if (!w) return toast("Connect a wallet first.");
                try { const res = await airdrop(conn, w.publicKey, 1, (msg) => toast(msg, 3000)); toast(`${res.sol} devnet SOL arrived`); }
                catch (e) { toast(humanError(e), 9000); }
              },
            }, "Airdrop SOL"),
            h("a", { class: "btn small ghost", href: "https://faucet.solana.com/", target: "_blank", rel: "noreferrer" }, "Solana faucet ↗"),
          ),
          bal,
        ),
      ),
      ticketBox,
      posBox,
      tradeMsg,
      h(
        "div",
        { class: "callout", id: "losing-claim-warning", style: "margin-top:14px" },
        h("strong", {}, "Claim warning: "),
        "After settlement, pm-AMM ",
        h("code", {}, "claim_winnings"),
        " burns both YES and NO shares atomically and pays 1 test USDC only per winning share. Claiming with only losing shares burns them for 0 mUSDC.",
      ),
      h("p", { class: "small muted", style: "margin:8px 0 0" }, "Trading uses PREDICT pm-AMM (2% fee on the USDC leg). Test USDC only; pm-AMM is not audited."),
    ),
  );
  refreshPrice();

  // Live Pyth devnet oracle ticks for the chart (auto-stops on route leave)
  if (feedInfo) {
    const pollPyth = async () => {
      if (!root.isConnected) return;
      try {
        const px = await readPythAccount(conn, feedInfo.pushAccount);
        chart.pushPythTick({
          price: Number(px.price) * 10 ** px.expo,
          conf: Number(px.conf) * 10 ** px.expo,
          publishTime: px.publishTime,
        });
      } catch {
        /* ignore transient RPC blip */
      }
    };
    void pollPyth();
    if (!r.settled && !r.voided) {
      const iv = window.setInterval(() => {
        if (!root.isConnected) {
          window.clearInterval(iv);
          return;
        }
        void pollPyth();
      }, 10_000);
    }
  }

  // ---- settlement: anyone can act as a watcher
  const settleMsg = h("div", { class: "small", id: "settle-msg", style: "margin-top:10px" });
  async function settleNow() {
    const w = wallet.current;
    if (!w) { toast("Connect a wallet first (top right)."); return; }
    if (!feedInfo) { settleMsg.textContent = `No devnet Pyth push account is configured for feed ${r.rule.feedId}.`; return; }
    settleMsg.textContent = `Reading live Pyth ${feedInfo.name} feed…`;
    try {
      const px = await readPythAccount(conn, feedInfo.pushAccount);
      const ev = m!.evidence;
      const km: KeeperMarket = { evidenceFlow: !!ev, outcome: m!.record.outcome, rule: r.rule, bestPublishTime: ev ? Number(ev.bestPublishTime.toString()) : 0 };
      const act = decide(nowSecs(), km, { feedId: px.feedId, price: px.price, conf: px.conf, expo: px.expo, publishTime: px.publishTime });
      const p = walletProvider(w);
      if (act.kind === "submit") {
        const s = await submitEvidence(p, m!.pmMarket, feedInfo.pushAccount);
        settleMsg.replaceChildren(h("div", { class: "callout ok", style: "margin:0" }, "Submitted update published ", iso(act.publishTime), ". ", h("a", { href: explorer(s, "tx"), target: "_blank", rel: "noreferrer" }, "View transaction ↗")));
      } else if (act.kind === "resolve") {
        const s = await resolveMarket(p, m!.pmMarket, feedInfo.pushAccount);
        settleMsg.replaceChildren(h("div", { class: "callout ok", style: "margin:0" }, "Resolved. ", h("a", { href: explorer(s, "tx"), target: "_blank", rel: "noreferrer" }, "View transaction ↗")));
      } else if (act.kind === "finalize") {
        const s = await finalizeMarket(p, m!.pmMarket);
        settleMsg.replaceChildren(h("div", { class: "callout ok", style: "margin:0" }, "Finalized. ", h("a", { href: explorer(s, "tx"), target: "_blank", rel: "noreferrer" }, "View transaction ↗")));
      } else if (act.kind === "void") {
        const s = await voidMarket(p, m!.pmMarket);
        settleMsg.replaceChildren(h("div", { class: "callout ok", style: "margin:0" }, "Voided on-chain. ", h("a", { href: explorer(s, "tx"), target: "_blank", rel: "noreferrer" }, "View transaction ↗"), " LPs can reclaim matched liquidity below."));
      } else {
        settleMsg.textContent = act.kind === "wait" ? `Nothing to submit right now: ${act.why}.` : act.kind === "stuck" ? act.why : "Already settled or voided.";
      }
    } catch (e) {
      settleMsg.replaceChildren(h("div", { class: "callout bad", style: "margin:0" }, humanError(e, "Could not settle")));
    }
  }

  async function voidAndReclaim() {
    const w = wallet.current;
    if (!w) { toast("Connect a wallet first (top right)."); return; }
    settleMsg.textContent = r.phase === "voided" ? "Reclaiming LP liquidity…" : "Voiding market and reclaiming LP liquidity…";
    try {
      const p = walletProvider(w);
      let vsig: string | null = null;
      if (r.phase !== "voided") vsig = await voidMarket(p, m!.pmMarket);
      const ret = await returnVoidedLiquidity(p, m!.pmMarket);
      const parts: (string | HTMLElement)[] = [];
      if (vsig) parts.push("Voided (", h("a", { href: explorer(vsig, "tx"), target: "_blank", rel: "noreferrer" }, "void tx"), "). ");
      parts.push(`Returned ${ret.returnedUsdc.toFixed(4)} test USDC`);
      if (ret.redeemSig) parts.push(" (", h("a", { href: explorer(ret.redeemSig, "tx"), target: "_blank", rel: "noreferrer" }, "redeem tx"), ")");
      if (ret.remainingYes > 0 || ret.remainingNo > 0) parts.push(` · remaining unpaired YES ${ret.remainingYes.toFixed(4)}, NO ${ret.remainingNo.toFixed(4)}`);
      settleMsg.replaceChildren(h("div", { class: "callout ok", style: "margin:0" }, ...parts));
      refreshPrice();
    } catch (e) {
      settleMsg.replaceChildren(h("div", { class: "callout bad", style: "margin:0" }, humanError(e, "Could not void or reclaim")));
    }
  }

  root.append(
    h("h2", {}, "Settlement"),
    h(
      "div",
      { class: "card rise" },
      h("p", { style: "margin-top:0" },
        r.phase === "settled"
          ? "This market is settled on-chain. Open the receipt to verify every line independently."
          : r.phase === "voided"
            ? "This market was voided after its window passed with no valid Pyth update. LPs can reclaim matched liquidity as test USDC:"
            : r.phase === "stuck"
              ? "The settlement window passed with no valid Pyth update. Anyone can void the market on-chain and LPs can reclaim matched liquidity:"
              : "A permissionless keeper submits the first in-window Pyth update after the event and finalizes. Anyone can act as a watcher too:",
      ),
      r.phase === "settled"
        ? h("a", { class: "btn", href: `/receipt/${addr}`, "data-link": true }, "Open the receipt")
        : r.phase === "voided"
          ? h("div", { class: "row" }, h("button", { class: "btn", id: "reclaim-lp", type: "button", onclick: voidAndReclaim }, "Reclaim LP liquidity"), h("a", { class: "btn secondary", href: `/receipt/${addr}`, "data-link": true }, "Open receipt"))
          : r.phase === "stuck"
            ? h("div", { class: "row" }, h("button", { class: "btn danger", id: "void-and-reclaim", type: "button", onclick: voidAndReclaim }, "Void market & return LP liquidity"), h("a", { class: "btn secondary", href: `/receipt/${addr}`, "data-link": true }, "Open receipt"))
            : h("button", { class: "btn secondary", id: "settle-now", type: "button", onclick: settleNow }, "Act as a watcher now"),
      settleMsg,
      h("p", { class: "small muted", style: "margin:10px 0 0" }, "The program never trusts whoever settles: later updates are refused (NotEarlier), and finalization only reads what was recorded."),
    ),

    h("h2", {}, "Resolution Profile"),
    h("p", { class: "small muted", style: "margin-top:-6px" }, "Verifiable facts, not a score. Each row states its basis and how to check it yourself."),
    factsTable(r.facts),
    h("div", { class: "row", style: "margin-top:16px" }, h("a", { class: "btn", href: `/receipt/${addr}`, "data-link": true }, "Open the receipt")),
  );
}
