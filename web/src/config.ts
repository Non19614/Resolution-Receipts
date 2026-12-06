import keepers from "../../config/keepers.json";

/** Runtime settings. The RPC can be overridden with ?rpc=... for people who have their own endpoint. */
export const RPC = new URLSearchParams(location.search).get("rpc") ?? "https://api.devnet.solana.com";
export const KEEPERS: { pubkey: string; label: string }[] = keepers.keepers;
export const BUILDER = keepers.builder;
