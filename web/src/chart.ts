/**
 * Compact 100% real-data Web3 trading chart for /market/<addr>.
 *
 * Two live on-chain views (zero fake candles, zero third-party APIs):
 * 1. pm-AMM Odds Curve — exact Gaussian invariant YES probability curve across trade sizes
 *    computed directly from live accrued pm-AMM reserves, with current YES% dot and live
 *    post-trade impact preview markers as the user edits the trade amount.
 * 2. Pyth Devnet Oracle vs. Strike — exact dashed horizontal Committed Strike line alongside
 *    live auto-ticking Solana devnet Pyth price & confidence band (and the settled Pyth dot
 *    once settled).
 */
import { estimateSwapOutput, priceFromReserves } from "@pm-amm/sdk";
import { strikeString, type PriceRuleParams } from "../../src/rules";
import type { PoolReserves } from "../../src/ticket";
import { assetIcon, probMicroBar, pythOraclePill } from "./assetIcons";
import { h } from "./dom";

export interface PythTick {
  price: number;
  conf: number;
  publishTime: number;
}

export interface MarketChartOptions {
  rule: PriceRuleParams;
  settledPrice?: number | null;
  settledOutcome?: "YES" | "NO" | null;
  settledPublishTime?: number | null;
  isVoided?: boolean;
}

export interface MarketChartHandle {
  el: HTMLElement;
  updatePool(reserves: PoolReserves | null, tradeAmountUsdc: number, marketOpen: boolean): void;
  pushPythTick(tick: PythTick): void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function elSvg(tag: string, attrs: Record<string, string | number> = {}, text?: string): SVGElement {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

function fmtPrice(v: number, expo: number): string {
  const dec = expo <= -4 ? 4 : 2;
  return `$${v.toFixed(dec)}`;
}

/** Computes exact post-trade implied YES probability after buying YES or NO on PREDICT pm-AMM. */
function postTradeYesProb(reserves: PoolReserves, side: "yes" | "no", usdcAmount: number): number | null {
  if (!(usdcAmount > 0)) return null;
  try {
    // estimateSwapOutput expects raw micro-USDC (6 decimals)
    const est = estimateSwapOutput(reserves.reserveYes, reserves.reserveNo, reserves.lEff, usdcAmount * 1e6, side);
    if (!Number.isFinite(est.priceAfter)) return null;
    return Math.max(0.005, Math.min(0.995, est.priceAfter));
  } catch {
    return null;
  }
}

export function createMarketChart(opts: MarketChartOptions): MarketChartHandle {
  const strikeNum = Number(opts.rule.strike) * 10 ** opts.rule.strikeExpo;
  const strikeLabel = `$${strikeString(opts.rule.strike, opts.rule.strikeExpo)}`;

  let tab: "curve" | "oracle" = opts.settledPrice != null || opts.isVoided ? "oracle" : "curve";
  let reserves: PoolReserves | null = null;
  let tradeUsdc = 2;
  let marketOpen = opts.settledPrice == null && !opts.isVoided;
  const ticks: PythTick[] = [];

  const headerPrice = h("div", { class: "chart-spot mono" }, "Reading Pyth devnet…");
  const probStrip = h("div", { class: "chart-prob-strip" });
  const canvasWrap = h("div", { class: "chart-canvas-wrap" });
  const footnote = h("div", { class: "small muted mono chart-foot" });

  const tabCurveBtn = h("button", { class: "chart-tab", type: "button" }, "pm-AMM Odds Curve");
  const tabOracleBtn = h("button", { class: "chart-tab", type: "button" }, "Pyth Oracle vs. Strike");

  tabCurveBtn.addEventListener("click", () => {
    tab = "curve";
    render();
  });
  tabOracleBtn.addEventListener("click", () => {
    tab = "oracle";
    render();
  });

  const el = h(
    "div",
    { class: "card chart-card rise", id: "market-chart-card" },
    h(
      "div",
      { class: "chart-head" },
      h(
        "div",
        { class: "row", style: "gap:10px" },
        assetIcon(opts.rule.feedName, 30),
        h(
          "div",
          {},
          h("div", { class: "row", style: "gap:8px" },
            h("strong", { style: "font-size:15px" }, opts.rule.feedName),
            h("span", { class: "small muted mono" }, `Strike ${strikeLabel}`),
          ),
          headerPrice,
        ),
      ),
      h("div", { class: "chart-tabs", role: "tablist" }, tabCurveBtn, tabOracleBtn),
    ),
    probStrip,
    canvasWrap,
    footnote,
  );

  function renderHeader() {
    tabCurveBtn.setAttribute("aria-pressed", tab === "curve" ? "true" : "false");
    tabOracleBtn.setAttribute("aria-pressed", tab === "oracle" ? "true" : "false");

    const latest = ticks[ticks.length - 1];
    if (opts.settledPrice != null && opts.settledOutcome) {
      const diff = opts.settledPrice - strikeNum;
      const pct = strikeNum > 0 ? (diff / strikeNum) * 100 : 0;
      const cls = opts.settledOutcome === "YES" ? "color:var(--rt-ok)" : "color:var(--rt-bad)";
      headerPrice.replaceChildren(
        h("span", { style: `font-weight:700;${cls}` }, `Settled ${opts.settledOutcome} at ${fmtPrice(opts.settledPrice, opts.rule.strikeExpo)}`),
        h("span", { class: "small muted" }, ` (${diff >= 0 ? "+" : ""}${pct.toFixed(2)}% vs strike)`),
      );
    } else if (latest) {
      const diff = latest.price - strikeNum;
      const pct = strikeNum > 0 ? (diff / strikeNum) * 100 : 0;
      const above = diff > 0;
      headerPrice.replaceChildren(
        h("span", { style: "font-weight:700" }, fmtPrice(latest.price, opts.rule.strikeExpo)),
        h("span", { style: `margin-left:8px;font-weight:600;color:${above ? "var(--rt-ok)" : "var(--rt-bad)"}` },
          `${diff >= 0 ? "+" : ""}${pct.toFixed(2)}% ${above ? "above" : "below"} strike`),
        h("span", { class: "small muted", style: "margin-left:6px" }, `±${fmtPrice(latest.conf, opts.rule.strikeExpo)}`),
      );
    }

    // YES / NO probability strip
    if (reserves && marketOpen) {
      const pYes = Math.max(0.001, Math.min(0.999, priceFromReserves(reserves.reserveYes, reserves.reserveNo, reserves.lEff)));
      const pNo = 1 - pYes;
      probStrip.replaceChildren(
        h("div", { class: "spread small mono", style: "margin-bottom:5px" },
          h("span", { style: "color:var(--rt-ok);font-weight:700" }, `YES ${(pYes * 100).toFixed(1)}%`),
          h("span", { class: "muted" }, "PREDICT pm-AMM Live Implied Odds"),
          h("span", { style: "color:var(--rt-bad);font-weight:700" }, `NO ${(pNo * 100).toFixed(1)}%`),
        ),
        probMicroBar(pYes),
      );
    } else if (opts.settledOutcome) {
      const pYes = opts.settledOutcome === "YES" ? 1 : 0;
      probStrip.replaceChildren(
        h("div", { class: "spread small mono", style: "margin-bottom:5px" },
          h("span", { style: "color:var(--rt-ok);font-weight:700" }, `YES ${pYes * 100}%`),
          h("span", { class: "muted" }, `Settled ${opts.settledOutcome} on-chain`),
          h("span", { style: "color:var(--rt-bad);font-weight:700" }, `NO ${(1 - pYes) * 100}%`),
        ),
        probMicroBar(pYes),
      );
    } else {
      probStrip.replaceChildren();
    }
  }

  function renderCurveSvg() {
    const W = 680, H = 176;
    const padL = 44, padR = 18, padT = 16, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const svg = elSvg("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart-svg", role: "img", "aria-label": "PREDICT pm-AMM YES probability curve" });

    // Horizontal percentage gridlines (25%, 50%, 75%)
    for (const pct of [0.25, 0.5, 0.75]) {
      const y = padT + (1 - pct) * plotH;
      svg.append(
        elSvg("line", {
          x1: padL, y1: y, x2: W - padR, y2: y,
          stroke: "var(--rt-rule)", "stroke-width": 1, "stroke-dasharray": pct === 0.5 ? "4 4" : "2 4",
        }),
        elSvg("text", { x: padL - 6, y: y + 4, "text-anchor": "end", fill: "var(--rt-dim)", "font-size": 10, "font-family": "var(--rt-mono)" }, `${Math.round(pct * 100)}%`),
      );
    }

    if (!reserves || !marketOpen) {
      svg.append(
        elSvg("text", { x: W / 2, y: H / 2, "text-anchor": "middle", fill: "var(--rt-muted)", "font-size": 12.5 },
          marketOpen ? "Reading live pm-AMM reserves from Solana devnet…" : "Trading closed — switch to Pyth Oracle vs. Strike to inspect settlement price."),
      );
      canvasWrap.replaceChildren(svg);
      footnote.replaceChildren(pythOraclePill(), h("span", {}, " Live curve computed from on-chain pm-AMM Gaussian reserves."));
      return;
    }

    const curYes = Math.max(0.005, Math.min(0.995, priceFromReserves(reserves.reserveYes, reserves.reserveNo, reserves.lEff)));
    const maxSpan = Math.max(20, Math.min(100, Math.ceil((tradeUsdc || 2) * 3)));
    const pts: { xVal: number; prob: number }[] = [];
    const steps = 32;
    for (let i = -steps; i <= steps; i++) {
      const xVal = (i / steps) * maxSpan;
      if (i === 0) {
        pts.push({ xVal: 0, prob: curYes });
      } else {
        const p = postTradeYesProb(reserves, xVal > 0 ? "yes" : "no", Math.abs(xVal));
        if (p !== null) pts.push({ xVal, prob: p });
      }
    }

    const xToPx = (xVal: number) => padL + ((xVal + maxSpan) / (2 * maxSpan)) * plotW;
    const yToPx = (prob: number) => padT + (1 - prob) * plotH;

    // Area fill under curve
    const lineD = pts.map((p, idx) => `${idx === 0 ? "M" : "L"}${xToPx(p.xVal).toFixed(1)},${yToPx(p.prob).toFixed(1)}`).join(" ");
    const areaD = `${lineD} L${xToPx(pts[pts.length - 1].xVal).toFixed(1)},${padT + plotH} L${xToPx(pts[0].xVal).toFixed(1)},${padT + plotH} Z`;

    const defs = elSvg("defs");
    const grad = elSvg("linearGradient", { id: "rtCurveFill", x1: "0", y1: "0", x2: "0", y2: "1" });
    grad.append(
      elSvg("stop", { offset: "0%", "stop-color": "var(--rt-brand)", "stop-opacity": "0.24" }),
      elSvg("stop", { offset: "100%", "stop-color": "var(--rt-brand)", "stop-opacity": "0.02" }),
    );
    defs.append(grad);
    svg.append(defs);

    // Center vertical line (current pool state x=0)
    const cx = xToPx(0), cy = yToPx(curYes);
    svg.append(
      elSvg("line", { x1: cx, y1: padT, x2: cx, y2: padT + plotH, stroke: "var(--rt-rule-strong)", "stroke-width": 1, "stroke-dasharray": "3 3" }),
      elSvg("path", { d: areaD, fill: "url(#rtCurveFill)" }),
      elSvg("path", { d: lineD, fill: "none", stroke: "var(--rt-brand)", "stroke-width": 2.4, "stroke-linecap": "round", "stroke-linejoin": "round" }),
    );

    // Trade-impact preview dots if user entered an amount > 0
    let impactNote = `Current pool: ${(curYes * 100).toFixed(1)}% YES`;
    if (tradeUsdc > 0 && tradeUsdc <= maxSpan) {
      const pYesAfter = postTradeYesProb(reserves, "yes", tradeUsdc);
      const pNoAfter = postTradeYesProb(reserves, "no", tradeUsdc);
      if (pYesAfter !== null) {
        const px = xToPx(tradeUsdc), py = yToPx(pYesAfter);
        svg.append(
          elSvg("circle", { cx: px, cy: py, r: 4.5, fill: "var(--rt-ok)", stroke: "var(--rt-card, #fbf9f3)", "stroke-width": 1.8 }),
          elSvg("text", { x: Math.min(W - padR - 4, px + 8), y: Math.max(padT + 11, py - 6), fill: "var(--rt-ok)", "font-size": 10, "font-weight": 700, "font-family": "var(--rt-mono)" },
            `+${tradeUsdc} YES → ${(pYesAfter * 100).toFixed(1)}%`),
        );
        impactNote += ` · +${tradeUsdc} mUSDC YES → ${(pYesAfter * 100).toFixed(1)}%`;
      }
      if (pNoAfter !== null) {
        const px = xToPx(-tradeUsdc), py = yToPx(pNoAfter);
        svg.append(
          elSvg("circle", { cx: px, cy: py, r: 4.5, fill: "var(--rt-bad)", stroke: "var(--rt-card, #fbf9f3)", "stroke-width": 1.8 }),
          elSvg("text", { x: Math.max(padL + 4, px - 8), y: Math.min(padT + plotH - 4, py + 14), "text-anchor": "end", fill: "var(--rt-bad)", "font-size": 10, "font-weight": 700, "font-family": "var(--rt-mono)" },
            `+${tradeUsdc} NO → ${(pNoAfter * 100).toFixed(1)}%`),
        );
      }
    }

    // Current pool glowing marker
    svg.append(
      elSvg("circle", { cx, cy, r: 9, fill: "var(--rt-brand)", "fill-opacity": 0.16 }),
      elSvg("circle", { cx, cy, r: 4.8, fill: "var(--rt-brand)", stroke: "var(--rt-card, #fbf9f3)", "stroke-width": 2 }),
      elSvg("text", { x: padL, y: H - 6, fill: "var(--rt-dim)", "font-size": 10, "font-family": "var(--rt-mono)" }, `← Buy NO (-${maxSpan} mUSDC)`),
      elSvg("text", { x: cx, y: H - 6, "text-anchor": "middle", fill: "var(--rt-ink)", "font-size": 10, "font-weight": 600, "font-family": "var(--rt-mono)" }, `Now ${(curYes * 100).toFixed(1)}%`),
      elSvg("text", { x: W - padR, y: H - 6, "text-anchor": "end", fill: "var(--rt-dim)", "font-size": 10, "font-family": "var(--rt-mono)" }, `Buy YES (+${maxSpan} mUSDC) →`),
    );

    canvasWrap.replaceChildren(svg);
    footnote.replaceChildren(h("span", {}, impactNote));
  }

  function renderOracleSvg() {
    const W = 680, H = 176;
    const padL = 68, padR = 18, padT = 18, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const svg = elSvg("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart-svg", role: "img", "aria-label": `${opts.rule.feedName} Pyth devnet oracle price vs committed strike` });

    const allPrices: number[] = [strikeNum];
    for (const t of ticks) {
      allPrices.push(t.price + t.conf, t.price - t.conf);
    }
    if (opts.settledPrice != null) allPrices.push(opts.settledPrice);

    let minP = Math.min(...allPrices);
    let maxP = Math.max(...allPrices);
    const span = Math.max(maxP - minP, strikeNum * 0.015, 0.01);
    minP -= span * 0.25;
    maxP += span * 0.25;
    const yToPx = (p: number) => padT + (1 - (p - minP) / (maxP - minP)) * plotH;

    // Subtle Y-axis labels (top, strike, bottom)
    for (const val of [maxP, minP]) {
      const y = yToPx(val);
      svg.append(
        elSvg("line", { x1: padL, y1: y, x2: W - padR, y2: y, stroke: "var(--rt-rule)", "stroke-width": 1, "stroke-dasharray": "2 4" }),
        elSvg("text", { x: padL - 6, y: y + 4, "text-anchor": "end", fill: "var(--rt-dim)", "font-size": 10, "font-family": "var(--rt-mono)" }, fmtPrice(val, opts.rule.strikeExpo)),
      );
    }

    // Committed strike horizontal dashed line
    const sy = yToPx(strikeNum);
    svg.append(
      elSvg("line", { x1: padL, y1: sy, x2: W - padR, y2: sy, stroke: "var(--rt-warn)", "stroke-width": 1.8, "stroke-dasharray": "6 4" }),
      elSvg("text", { x: padL - 6, y: sy + 4, "text-anchor": "end", fill: "var(--rt-warn)", "font-size": 10.5, "font-weight": 700, "font-family": "var(--rt-mono)" }, strikeLabel),
      elSvg("text", { x: W - padR - 4, y: Math.max(padT + 10, sy - 5), "text-anchor": "end", fill: "var(--rt-warn)", "font-size": 10, "font-weight": 600, "font-family": "var(--rt-mono)" }, `COMMITTED STRIKE ${strikeLabel}`),
    );

    if (opts.settledPrice != null && opts.settledOutcome) {
      const ySettle = yToPx(opts.settledPrice);
      const col = opts.settledOutcome === "YES" ? "var(--rt-ok)" : "var(--rt-bad)";
      const xSettle = padL + plotW * 0.62;
      svg.append(
        elSvg("line", { x1: padL, y1: ySettle, x2: xSettle, y2: ySettle, stroke: col, "stroke-width": 2.4 }),
        elSvg("circle", { cx: xSettle, cy: ySettle, r: 9, fill: col, "fill-opacity": 0.18 }),
        elSvg("circle", { cx: xSettle, cy: ySettle, r: 5, fill: col, stroke: "var(--rt-card, #fbf9f3)", "stroke-width": 2 }),
        elSvg("text", { x: xSettle + 10, y: ySettle + 4, fill: col, "font-size": 11, "font-weight": 700, "font-family": "var(--rt-mono)" },
          `Settling Pyth ${fmtPrice(opts.settledPrice, opts.rule.strikeExpo)} → ${opts.settledOutcome}`),
      );
    } else if (ticks.length > 0) {
      const n = ticks.length;
      const xOf = (i: number) => (n === 1 ? padL + plotW * 0.72 : padL + (i / (n - 1)) * (plotW - 16));
      const latest = ticks[n - 1];
      const col = latest.price > strikeNum ? "var(--rt-ok)" : "var(--rt-bad)";

      if (n === 1) {
        // Horizontal live ticker line + ±conf band
        const y0 = yToPx(latest.price);
        const yHi = yToPx(latest.price + latest.conf);
        const yLo = yToPx(latest.price - latest.conf);
        svg.append(
          elSvg("rect", { x: padL, y: yHi, width: plotW * 0.72, height: Math.max(2, yLo - yHi), fill: col, "fill-opacity": 0.12 }),
          elSvg("line", { x1: padL, y1: y0, x2: xOf(0), y2: y0, stroke: col, "stroke-width": 2.2 }),
        );
      } else {
        const lineD = ticks.map((t, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yToPx(t.price).toFixed(1)}`).join(" ");
        const upperD = ticks.map((t, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yToPx(t.price + t.conf).toFixed(1)}`).join(" ");
        const lowerD = [...ticks].reverse().map((t, ri) => `L${xOf(n - 1 - ri).toFixed(1)},${yToPx(t.price - t.conf).toFixed(1)}`).join(" ");
        svg.append(
          elSvg("path", { d: `${upperD} ${lowerD} Z`, fill: col, "fill-opacity": 0.14 }),
          elSvg("path", { d: lineD, fill: "none", stroke: col, "stroke-width": 2.4, "stroke-linejoin": "round", "stroke-linecap": "round" }),
        );
      }

      const lx = xOf(n - 1), ly = yToPx(latest.price);
      svg.append(
        elSvg("circle", { cx: lx, cy: ly, r: 8, fill: col, "fill-opacity": 0.18 }),
        elSvg("circle", { cx: lx, cy: ly, r: 4.5, fill: col, stroke: "var(--rt-card, #fbf9f3)", "stroke-width": 1.8 }),
      );
    } else {
      svg.append(
        elSvg("text", { x: W / 2, y: H / 2, "text-anchor": "middle", fill: "var(--rt-muted)", "font-size": 12.5 }, "Polling live Pyth devnet push account…"),
      );
    }

    svg.append(
      elSvg("text", { x: padL, y: H - 6, fill: "var(--rt-dim)", "font-size": 10, "font-family": "var(--rt-mono)" },
        opts.settledPrice != null
          ? "On-chain settling Pyth PriceUpdateV2 vs. committed strike"
          : `Live Solana devnet Pyth ticks (${ticks.length} sample${ticks.length === 1 ? "" : "s"} · auto-refreshing)`),
    );

    canvasWrap.replaceChildren(svg);
    footnote.replaceChildren(pythOraclePill(), h("span", {}, " Direct Solana devnet Pyth push account — zero third-party price APIs."));
  }

  function render() {
    renderHeader();
    if (tab === "curve") renderCurveSvg();
    else renderOracleSvg();
  }

  render();

  return {
    el,
    updatePool(nextReserves, amount, open) {
      reserves = nextReserves;
      tradeUsdc = amount;
      marketOpen = open;
      render();
    },
    pushPythTick(tick) {
      const prev = ticks[ticks.length - 1];
      if (!prev || prev.publishTime !== tick.publishTime || prev.price !== tick.price) {
        ticks.push(tick);
        if (ticks.length > 40) ticks.shift();
      }
      render();
    },
  };
}
