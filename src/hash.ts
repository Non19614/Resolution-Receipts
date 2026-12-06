import { sha256 as nobleSha256 } from "@noble/hashes/sha2.js";
import { Buffer } from "buffer";

/** JSON with object keys sorted at every level, so equal data always hashes equally. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== "object") {
    if (typeof v === "number" && !Number.isFinite(v)) throw new Error("non-finite number in canonical JSON");
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
    .join(",")}}`;
}

/** Pure-JS SHA-256 (@noble/hashes) so the same code hashes identically in Node and in the browser. */
export const sha256 = (data: string | Uint8Array): Buffer => Buffer.from(nobleSha256(typeof data === "string" ? new TextEncoder().encode(data) : data));
export const sha256Hex = (data: string | Uint8Array): string => sha256(data).toString("hex");
