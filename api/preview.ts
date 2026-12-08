/**
 * Vercel Serverless Function for dynamic Open Graph / Twitter Card link previews
 * when social/chat crawlers fetch /market/<ADDR> or /receipt/<ADDR>.
 * Zero external dependencies and zero secrets: reads public Solana devnet
 * Record accounts via JSON-RPC and decodes exact Borsh offsets.
 */

const ORIGIN = "https://resolution-trust.vercel.app";
const RPC = process.env.RT_RPC_URL ?? "https://api.devnet.solana.com";
const PROGRAM_ID = "GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP";
const RECORD_SIZE = 296;

const FEED_NAMES: Record<string, string> = {
  ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d: "SOL/USD",
  e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43: "BTC/USD",
  ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace: "ETH/USD",
  "765d2ba906dbc32ca17cc11f5310a89e9ee1f6420508c63861f2f8ba4ee34bb2": "XAU/USD",
  "0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996": "JUP/USD",
  "0bbf28e9a841a1cc788f6a361b17ca072d0ea3098a1e5df1c3922d06719579ff": "PYTH/USD",
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const iso = (t: number) => new Date(t * 1000).toISOString().replace(".000Z", "Z");

function formatStrike(strike: bigint, expo: number): string {
  if (expo >= 0) return (strike * 10n ** BigInt(expo)).toString();
  const neg = strike < 0n;
  const s = (neg ? -strike : strike).toString().padStart(-expo + 1, "0");
  const cut = s.length + expo;
  return `${neg ? "-" : ""}${s.slice(0, cut)}.${s.slice(cut)}`;
}

async function fetchRecordPreview(addr: string): Promise<{ feedName: string; strike: string; end: string; outcome: string; rulesHash: string; windowSecs: number } | null> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getProgramAccounts",
      params: [
        PROGRAM_ID,
        {
          encoding: "base64",
          filters: [
            { dataSize: RECORD_SIZE },
            { memcmp: { offset: 40, bytes: addr } },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { result?: Array<{ account?: { data?: [string, string] } }> };
  const b64 = body.result?.[0]?.account?.data?.[0];
  if (!b64) return null;
  const buf = Buffer.from(b64, "base64");
  if (buf.length < RECORD_SIZE) return null;

  const rulesHash = buf.subarray(80, 112).toString("hex");
  const feedId = buf.subarray(144, 176).toString("hex");
  const strike = buf.readBigInt64LE(176);
  const strikeExpo = buf.readInt32LE(184);
  const endTs = Number(buf.readBigInt64LE(188));
  const windowSecs = buf.readUInt32LE(196);
  const outcomeCode = buf.readUInt8(218);

  const outcome = outcomeCode === 1
    ? "Settled YES"
    : outcomeCode === 2
      ? "Settled NO"
      : outcomeCode === 3
        ? "Voided (VOID)"
        : "Open / awaiting settlement";

  return {
    feedName: FEED_NAMES[feedId] ?? "Pyth feed",
    strike: formatStrike(strike, strikeExpo),
    end: iso(endTs),
    outcome,
    rulesHash,
    windowSecs,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default async function handler(req: any, res: any) {
  const kind = req.query?.kind === "receipt" ? "receipt" : "market";
  const addr = typeof req.query?.addr === "string" ? req.query.addr.trim() : "";
  const url = `${ORIGIN}/${kind}/${addr}`;

  let title = "Resolution Receipts";
  let desc = "Self-settling Pyth price market on Solana devnet where no admin can set the price or resolve by hand, and anyone can recompute the receipt.";

  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) {
    try {
      const rec = await fetchRecordPreview(addr);
      if (rec) {
        const q = `Will ${rec.feedName} be above $${rec.strike} at ${rec.end}?`;
        title = kind === "receipt" ? `Receipt (${rec.outcome}): ${q}` : `${q} — Resolution Receipts`;
        desc = `${rec.outcome}. Rules hash ${rec.rulesHash.slice(0, 12)}… locked on Solana devnet (${rec.windowSecs}s Pyth window; creator cannot override; upgrade authority frozen). Recompute independently.`;
      }
    } catch { /* fall back to default meta tags */ }
  }

  const imageAlt = "Resolution Receipts — Rules locked before the event. Receipts anyone can recompute.";
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
  res.status(200).send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${esc(title)}</title>
    <link rel="canonical" href="${esc(url)}" />
    <meta name="description" content="${esc(desc)}" />
    <meta name="theme-color" content="#0f5c52" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Resolution Receipts" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(desc)}" />
    <meta property="og:image" content="${ORIGIN}/og-card.png" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${esc(imageAlt)}" />
    <meta property="og:url" content="${esc(url)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(desc)}" />
    <meta name="twitter:image" content="${ORIGIN}/og-card.png" />
    <meta name="twitter:image:alt" content="${esc(imageAlt)}" />
  </head>
  <body><p><a href="${esc(url)}">${esc(title)}</a></p></body>
</html>`);
}
