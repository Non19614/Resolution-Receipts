/**
 * Pure formatting & state logic for the <rt-market market="..."> custom element.
 * Shared with unit tests (test/embed.test.ts) so badge gating, ticket display,
 * and mismatch/error handling are verified offline without a browser.
 */
import type { ReceiptApiResponse } from "../api/receipt";

export interface EmbedViewModel {
  status: "verified" | "mismatch";
  badgeText: string;
  phaseBadge: string;
  question: string;
  primarySentence: string;
  secondarySentence: string | null;
  oddsLine: string | null;
  authorityLine: string;
  marketUrl: string;
  receiptUrl: string;
  checksPassed: number;
  checksTotal: number;
  failing: string[];
}

export function buildEmbedViewModel(data: ReceiptApiResponse): EmbedViewModel {
  const checksTotal = Array.isArray(data.checks) ? data.checks.length : 0;
  const checksPassed = Array.isArray(data.checks) ? data.checks.filter((c) => c.ok).length : 0;
  const failing = Array.isArray(data.failing) ? data.failing : [];
  const isVerified = data.verified === true && failing.length === 0 && checksTotal > 0 && checksPassed === checksTotal;

  const badgeText = isVerified
    ? `VERIFIED · ${checksPassed}/${checksTotal} CHECKS`
    : `MISMATCH · ${failing.length || checksTotal - checksPassed} FAILED`;

  let phaseBadge = data.phase.toUpperCase();
  if (data.settled) phaseBadge = `SETTLED · ${data.settled.outcome}`;
  else if (data.voided) phaseBadge = "VOIDED";
  else if (data.phase === "before-event") phaseBadge = "OPEN · LIVE";

  const yesPrice = data.ticket?.yesPrice;
  const oddsLine =
    typeof yesPrice === "number" && Number.isFinite(yesPrice)
      ? `YES ${(yesPrice * 100).toFixed(1)}% · NO ${((1 - yesPrice) * 100).toFixed(1)}%`
      : null;

  const primarySentence = data.ticket?.yes ?? data.ticket?.summary ?? data.phaseText;
  const secondarySentence = data.ticket?.yes && data.ticket?.no ? data.ticket.no : null;
  const authorityLine = data.upgradeAuthority === null
    ? "Solana devnet · Upgrade authority: none"
    : `Solana devnet · Upgrade authority: ${data.upgradeAuthority.slice(0, 8)}…`;

  return {
    status: isVerified ? "verified" : "mismatch",
    badgeText,
    phaseBadge,
    question: data.question,
    primarySentence,
    secondarySentence,
    oddsLine,
    authorityLine,
    marketUrl: data.urls?.market ?? `https://resolution-trust.vercel.app/market/${data.market}`,
    receiptUrl: data.urls?.receipt ?? `https://resolution-trust.vercel.app/receipt/${data.market}`,
    checksPassed,
    checksTotal,
    failing,
  };
}

export function escapeEmbedHtml(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderEmbedCardHtml(vm: EmbedViewModel): string {
  const e = escapeEmbedHtml;
  const badgeClass = vm.status === "verified" ? "badge ok" : "badge bad";
  const oddsHtml = vm.oddsLine ? `<span class="odds">${e(vm.oddsLine)}</span>` : "";
  const secondaryHtml = vm.secondarySentence
    ? `<p class="ticket secondary"><strong>NO:</strong> ${e(vm.secondarySentence)}</p>`
    : "";
  const primaryLabel = vm.secondarySentence ? `<strong>YES:</strong> ` : "";
  return `
    <article class="card" data-status="${e(vm.status)}">
      <header class="top">
        <span class="brand">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21v-16a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v16l-3 -2l-2 2l-2 -2l-2 2l-2 -2l-3 2"/><path d="M9 10l2 2l4 -4"/></svg>
          Resolution Receipts
        </span>
        <span class="${badgeClass}">${e(vm.badgeText)}</span>
      </header>
      <div class="meta">
        <span class="phase">${e(vm.phaseBadge)}</span>
        ${oddsHtml}
      </div>
      <h3 class="q">${e(vm.question)}</h3>
      <div class="ticket-box">
        <p class="ticket">${primaryLabel}${e(vm.primarySentence)}</p>
        ${secondaryHtml}
      </div>
      <footer class="foot">
        <span class="auth">${e(vm.authorityLine)}</span>
        <span class="links">
          <a href="${e(vm.marketUrl)}" target="_blank" rel="noreferrer">Open market ↗</a>
          <a href="${e(vm.receiptUrl)}" target="_blank" rel="noreferrer">Audit receipt ↗</a>
        </span>
      </footer>
    </article>
  `.trim();
}
