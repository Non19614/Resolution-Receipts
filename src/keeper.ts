/**
 * Decision logic of the public keeper: what to do next for one market, given what is on-chain and what the Pyth feed
 * holds right now. Pure (no network, no clock), so every case is unit-tested.
 *
 * The keeper is the "one honest watcher" the earliest-wins rule needs: it submits the first valid in-window update it
 * sees, then finalizes. Anyone may run it; the program does not trust it, because a later update can never replace an
 * earlier one and finalize only reads what was recorded.
 */
import { FINALIZE_DELAY_SECS, VOID_DELAY_SECS, evaluateRule } from "./rules";

export interface KeeperMarket {
  /** true for markets created from M2 on (they have an evidence account); false for legacy markets. */
  evidenceFlow: boolean;
  /** 0 unresolved, 1 YES, 2 NO, 3 VOID. */
  outcome: number;
  rule: { feedId: string; strike: bigint; strikeExpo: number; endTs: number; windowSecs: number; maxConfBps: number };
  /** publish_time of the recorded candidate (evidence flow), 0 if none. */
  bestPublishTime: number;
}

export interface KeeperFeed { feedId: string; price: bigint; conf: bigint; expo: number; publishTime: number }

export type KeeperAction =
  | { kind: "wait"; why: string }
  | { kind: "submit"; publishTime: number }
  | { kind: "resolve"; publishTime: number }
  | { kind: "finalize" }
  | { kind: "void"; why: string }
  | { kind: "stuck"; why: string }
  | { kind: "done" };

/** Seconds after the window during which the feed may still hold an in-window update worth submitting. */
export const SUBMIT_GRACE_SECS = 5;

export function decide(now: number, m: KeeperMarket, feed: KeeperFeed | null): KeeperAction {
  if (m.outcome !== 0) return { kind: "done" };
  const { endTs, windowSecs } = m.rule;
  const windowEnd = endTs + windowSecs;
  const voidAt = windowEnd + VOID_DELAY_SECS;
  if (now < endTs) return { kind: "wait", why: `event in ${endTs - now}s` };

  const verdict = feed ? evaluateRule(m.rule, feed) : null;

  if (!m.evidenceFlow) {
    // Legacy: the first valid in-window update submitted settles the market.
    if (now >= voidAt) return { kind: "void", why: "legacy market: the window and void delay passed with no settlement" };
    if (now > windowEnd + SUBMIT_GRACE_SECS) return { kind: "wait", why: `window closed with no settlement; voiding opens in ${voidAt - now}s` };
    return verdict?.ok ? { kind: "resolve", publishTime: feed!.publishTime } : { kind: "wait", why: verdict && !verdict.ok ? `feed not valid evidence (${verdict.reason})` : "no feed reading" };
  }

  if (now <= windowEnd + SUBMIT_GRACE_SECS && verdict?.ok && (m.bestPublishTime === 0 || feed!.publishTime < m.bestPublishTime))
    return { kind: "submit", publishTime: feed!.publishTime };

  const finalizeAt = windowEnd + FINALIZE_DELAY_SECS;
  if (m.bestPublishTime !== 0) return now >= finalizeAt ? { kind: "finalize" } : { kind: "wait", why: `finalization opens in ${finalizeAt - now}s` };
  if (now >= voidAt) return { kind: "void", why: "no valid in-window update was submitted before the void timeout" };
  if (now > windowEnd + SUBMIT_GRACE_SECS) return { kind: "wait", why: `window closed with no evidence; voiding opens in ${voidAt - now}s` };
  return { kind: "wait", why: verdict && !verdict.ok ? `feed not valid evidence (${verdict.reason})` : "no feed reading" };
}
