import { createHash } from "node:crypto";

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

export const sha256 = (data: string | Buffer): Buffer => createHash("sha256").update(data).digest();
export const sha256Hex = (data: string | Buffer): string => sha256(data).toString("hex");
