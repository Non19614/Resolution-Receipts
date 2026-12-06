// Must be the first import: the Solana and Anchor libraries expect Node's Buffer and a few globals.
import { Buffer } from "buffer";
const g = globalThis as unknown as Record<string, unknown>;
g.Buffer = g.Buffer ?? Buffer;
g.global = g.global ?? globalThis;
g.process = g.process ?? { env: {} };
