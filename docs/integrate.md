# Embedding & Integration Guide

Resolution Receipts is **designed to be embedded**. Tested embedding paths built in this repo today:
1. **Chat link previews** (Telegram, Discord, and X unfurls on `/market/<market>` and `/receipt/<market>`).
2. **Drop-in `<rt-market market="...">` custom element** (`web/public/embed.js`, live demo at <https://resolution-trust.vercel.app/embed-demo>).
3. **Receipt JSON API** (`GET /api/receipt/<market>`) and keyless TypeScript recomputation helpers (`buildReceipt`).

No external third-party production integrators are live yet.

This guide shows how another app, website, or trading-group bot can:
1. Drop `<rt-market market="...">` onto any HTML page in two lines (own zero-dependency Web Component).
2. Create a self-settling market where no admin can set the price or resolve by hand.
3. Fetch recomputed receipt checks and live ticket quotes over HTTP (`GET /api/receipt/<market>`).
4. Independently recompute the exact same receipt checks directly from Solana devnet without trusting our server.

All code paths below are exercised by `test/api-receipt.test.ts` and `test/embed.test.ts` (offline unit tests) plus live Solana devnet verification.

---

## 0. Drop-in `<rt-market>` custom element (2 lines of HTML)

Any static site, blog, newsletter, or forum can embed a live market card with zero dependencies and Shadow DOM style isolation. The widget fetches `GET /api/receipt/<market>`, displays the plain-language ticket sentence (or settled/voided outcome), and gates its **VERIFIED** badge strictly on `verified === true` and zero failing checks.

Live demonstration page (using `<rt-market>` like a third-party site): <https://resolution-trust.vercel.app/embed-demo>

```html
<script type="module" src="https://resolution-trust.vercel.app/embed.js"></script>
<rt-market market="At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo" amount="2"></rt-market>
```

**Supported attributes:**
- `market` *(required)* — Solana devnet pm-AMM market pubkey (base58).
- `amount` *(optional, default `"2"`)* — mUSDC quote size for the plain-language buy ticket on open markets.
- `api-base` *(optional, default `"https://resolution-trust.vercel.app"`)* — override API origin when pointing at a self-hosted receipt endpoint.

Verified in `test/embed.test.ts` (live pm-AMM ticket parity with `src/ticket.ts`, verified vs. mismatch badge gating, and zero-dependency Shadow DOM check).

---

## 1. Create a market from another app

When you create a market through `createMarket()` (or invoke `resolution_trust::create_market` directly via Anchor CPI), the frozen program (`GVwDtXTzxxj1A9tLPfmkPmMSkjuthXZ4BBxnaDwxTmZP`, `Authority: none`) commits your `rules_hash` and `sources_hash` before `endTs` and creates the PREDICT `pm_amm` market with Resolution Trust's PDA (`6gHUw4ShktfWy6hwA2NC5G2YbnLkrei9B44iRtgoxmxe`) as the resolution authority. Neither your app nor the group admin can resolve the pool by hand afterward.

```ts
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { Connection, Keypair } from "@solana/web3.js";
import { feedByName } from "../src/constants";
import { readPythAccount } from "../src/pyth";
import { createMarket } from "../src/tx";
import type { PriceRuleParams } from "../src/rules";

export async function launchGroupPool(creatorKeypair: Keypair, strikeUsd: number, endTs: number) {
  const conn = new Connection("https://api.devnet.solana.com", "confirmed");
  const provider = new AnchorProvider(conn, new Wallet(creatorKeypair), { commitment: "confirmed" });

  const feed = feedByName("SOL/USD")!;
  // Optional sanity read so your UI displays the live Pyth devnet price before signing.
  const spot = await readPythAccount(conn, feed.pushAccount);
  console.log("Live Pyth SOL/USD:", Number(spot.price) * 10 ** spot.expo);

  const rule: PriceRuleParams = {
    feedId: feed.id,
    feedName: feed.name,
    strike: BigInt(Math.round(strikeUsd * 10 ** -feed.strikeExpo)),
    strikeExpo: feed.strikeExpo, // -2 => cents
    endTs,                        // must be >= now + 300s (pm-AMM minimum duration)
    windowSecs: 300,              // 10..3600s; earliest valid in-window Pyth update wins
    maxConfBps: 100,              // 1..1000 bps max Pyth confidence interval
  };

  // Locks rules_hash + sources_hash on Solana, creates pm-AMM pool with PDA authority, deposits 10 mUSDC LP.
  const created = await createMarket(provider, rule, 5000, 10);
  const market = created.pmMarket.toBase58();
  return {
    market,
    rulesHash: created.rulesHash,
    sourcesHash: created.sourcesHash,
    shareUrl: `https://resolution-trust.vercel.app/market/${market}`,
    receiptUrl: `https://resolution-trust.vercel.app/receipt/${market}`,
    receiptApiUrl: `https://resolution-trust.vercel.app/api/receipt/${market}`,
  };
}
```

---

## 2. Verify a receipt over HTTP (`GET /api/receipt/<market>`)

For chat bots, dashboards, or lightweight embeds that want a single CORS-enabled JSON call:

```bash
curl -s https://resolution-trust.vercel.app/api/receipt/D1s6MbedDNVAd2HspXW63zE4hjgzsbtQL5gC3xBoGQcr | jq '{verified, phase, settled, failing, checks: (.checks | map({id, ok}))}'
```

```ts
export async function fetchReceiptJson(market: string, baseUrl = "https://resolution-trust.vercel.app") {
  const res = await fetch(`${baseUrl}/api/receipt/${encodeURIComponent(market)}`);
  if (!res.ok) throw new Error(`Receipt API HTTP ${res.status}: ${await res.text()}`);
  const data = await res.json();
  if (!data.verified) {
    throw new Error(`Receipt check failed (${data.failing.join(", ")})`);
  }
  return data;
}
```

**Response fields (`schema: "resolution-receipt/v1"`):**
- `verified`: `boolean` (`true` iff `failing.length === 0`)
- `upgradeAuthority`: `null` when permanently frozen on-chain (`Authority: none`)
- `phase`: `"before-event" | "window-open" | "awaiting-finalize" | "finalizable" | "settled" | "voided" | "stuck"`
- `settled`: `{ outcome: "YES" | "NO", price, publishTime, settler, settlerKind }` or `null`
- `voided`: `{ settler, settlerKind, slot }` or `null`
- `ticket`: `{ costUsdc, yesPrice, yes, no, summary }` — live pm-AMM buy ticket sentences on open markets (matching `src/ticket.ts`), or settled/voided outcome summary when closed
- `checks`: array of `{ id, group, label, ok, detail, verify }` — every recomputed check with its CLI command
- `failing`: array of failing check IDs (empty when `verified === true`)
- `urls`: `{ market, receipt, api }`

**Error responses:**
- `400` — invalid Solana base58 address
- `404` — no Resolution Trust `Record` account exists for that address on devnet
- `405` — non-`GET` method
- `502` — Solana devnet RPC unreachable

---

## 3. Recompute independently without trusting our API

Because `/api/receipt/<market>` is a convenience endpoint hosted by us, any integrating app or auditor can run the exact same recomputation directly against Solana devnet RPC with **zero keys and zero calls to our servers**:

```ts
import { Connection, PublicKey } from "@solana/web3.js";
import keepersConfig from "../config/keepers.json";
import { programInstructions, readMarket, readUpgradeAuthority } from "../src/read";
import { buildReceipt } from "../src/receipt";

export async function verifyReceiptTrustlessly(marketAddr: string, rpc = "https://api.devnet.solana.com") {
  const conn = new Connection(rpc, "confirmed");
  const pmMarket = new PublicKey(marketAddr);

  const [market, up] = await Promise.all([readMarket(conn, pmMarket), readUpgradeAuthority(conn)]);
  if (!market) throw new Error(`No Resolution Trust market at ${marketAddr}`);

  const receipt = buildReceipt(market, {
    now: Math.floor(Date.now() / 1000),
    upgradeAuthority: up.authority ? up.authority.toBase58() : null,
    keepers: keepersConfig.keepers,
    builder: keepersConfig.builder,
    instructions: programInstructions(),
  });

  return {
    verified: receipt.failing.length === 0,
    phase: receipt.phase,
    settled: receipt.settled,
    voided: receipt.voided,
    checks: receipt.checks,
    failing: receipt.failing,
  };
}
```

---

## 4. Chat link previews (live integration today)

Sharing any market or receipt link copies:
- `https://resolution-trust.vercel.app/market/<market>`
- `https://resolution-trust.vercel.app/receipt/<market>`

When Telegram (`TelegramBot`), Discord (`Discordbot`), or X (`Twitterbot`) crawls either URL, `vercel.json` routes the crawler to `api/preview.ts`, which reads the live on-chain `Record` and serves accurate Open Graph (`og:title`, `og:description`, `og:image`, `1200×630` PNG, `og:url`), Twitter Card (`summary_large_image`), and Discord accent (`theme-color: #0f5c52`) metadata while human browsers load the interactive SPA.
