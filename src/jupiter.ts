import { JUPITER_PREDICTION_API } from "./config";

export interface JupMarket {
  provider: string;
  marketId: string;
  status: string;
  result: string | null;
  title: string;
  openTime: number | null;
  closeTime: number | null;
  rulesPrimary: string;
  rulesSecondary: string;
  resolveAt: number | null;
  /** Polymarket-provided markets only: the on-chain condition id, usable on Polymarket's own API. */
  conditionId?: string | null;
  pricing?: { buyYesPriceUsd: number; sellYesPriceUsd: number; buyNoPriceUsd: number; sellNoPriceUsd: number; volume: number };
}

export interface JupEvent {
  eventId: string;
  category: string;
  metadata: { title: string; closeTime?: string; series?: string };
  closeCondition?: string;
  markets: JupMarket[];
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${JUPITER_PREDICTION_API}${path}`, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Jupiter Prediction API ${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

export const fetchJupMarket = (marketId: string) => get<JupMarket>(`/markets/${encodeURIComponent(marketId)}`);
export const fetchJupEvent = (eventId: string) => get<JupEvent>(`/events/${encodeURIComponent(eventId)}`);
export const fetchJupEvents = (limit = 20, start = 0) =>
  get<{ data: JupEvent[]; pagination: { start: number; end: number; hasNext: boolean } }>(
    `/events?limit=${limit}&start=${start}`,
  );

/**
 * This market's own UMA status history from Polymarket's API (`umaResolutionStatuses`, e.g.
 * ["proposed","disputed"]). Returns null if the lookup fails or the market is not found, so the
 * scorer can tell "no history" ([]) from "not looked up" (null).
 */
export async function fetchUmaStatuses(conditionId: string): Promise<string[] | null> {
  try {
    const res = await fetch(`https://gamma-api.polymarket.com/markets?condition_ids=${encodeURIComponent(conditionId)}`, { headers: { accept: "application/json" } });
    if (!res.ok) return null;
    const rows = (await res.json()) as { umaResolutionStatuses?: string }[];
    if (!rows.length) return null;
    return JSON.parse(rows[0].umaResolutionStatuses || "[]") as string[];
  } catch {
    return null;
  }
}

export const isJupMarketId = (id: string) => /^[A-Z]+-[A-Za-z0-9_.-]+$/.test(id);
