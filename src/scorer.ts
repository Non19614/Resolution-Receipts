/**
 * Method dispatcher. Score anchors and snapshots record the method version they were produced with,
 * and every consumer (`rescore`, `verify`) recomputes with exactly that version:
 *   v1: src/scoring/v1.ts (FROZEN, M1)
 *   v2: src/scoring/v2.ts (current)
 */
import * as v1 from "./scoring/v1";
import * as v2 from "./scoring/v2";
import { canonicalJson, sha256, sha256Hex } from "./hash";

export { MissingDataError } from "./scoring/v1";
export { SUBSCORE_KEYS, METHOD_VERSION as LATEST_VERSION, PRIORS_SHA256 } from "./scoring/v2";
export type { SubscoreKey } from "./scoring/v2";

/** Superset input accepted by every version; a version ignores fields it does not know. */
export type ScoreInput = v2.ScoreInputV2;
export type AnyResult = v1.ScoreResult | v2.ScoreResultV2;

/** On-chain marker for "no data" in a v2+ anchored sub-score (matches NA_SUBSCORE in the program). */
export const NA_SUBSCORE = 65535;

export const SUPPORTED_VERSIONS = [1, 2] as const;

export function scoreWith(version: number, input: ScoreInput): AnyResult {
  if (version === 1) return v1.score(input as unknown as v1.ScoreInput);
  if (version === 2) return v2.score(input);
  throw new Error(`unknown scoring method version ${version} (supported: ${SUPPORTED_VERSIONS.join(", ")})`);
}

/** Latest method. */
export const score = (input: ScoreInput): v2.ScoreResultV2 => v2.score(input);

/** sha256 of the canonical JSON of the input object exactly as stored: independent of the method version. */
export const inputsHash = (input: unknown): string => sha256Hex(canonicalJson(input));
/**
 * On-chain anchor key. v1 anchors keep the bare subject (`jup:ID`), so they are never overwritten; later
 * versions anchor under `subject@vN`. A re-score with a newer method therefore adds an anchor next to the old one.
 */
export const anchorSubject = (subject: string, version: number): string => (version === 1 ? subject : `${subject}@v${version}`);
export const subjectHash = (subject: string): Buffer => sha256(subject);

export const subscoreValues = (r: AnyResult): (number | null)[] =>
  v2.SUBSCORE_KEYS.map((k) => (r.subscores as Record<string, number | null>)[k] ?? null);

/** Sub-scores as anchored on-chain: null becomes NA_SUBSCORE. */
export const subscoresForChain = (r: AnyResult): number[] => subscoreValues(r).map((s) => (s === null ? NA_SUBSCORE : s));

/** Inverse of `subscoresForChain`. */
export const subscoresFromChain = (xs: number[]): (number | null)[] => xs.map((s) => (s === NA_SUBSCORE ? null : s));
