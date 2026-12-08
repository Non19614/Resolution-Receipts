# Devnet Faucet (`api/faucet.ts` & `src/faucet.ts`)

The devnet faucet is an optional **convenience service** hosted on Vercel serverless with Upstash Redis KV. It holds a small devnet-only balance (`mUSDC` + devnet SOL) and **cannot affect markets, committed rules, Pyth prices, or settlements**.

## Deployment & secret policy (Production only)

- **Production only:** Set faucet secrets (`RT_FAUCET_KEY_JSON`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `RT_FAUCET_IP_SALT`, `RT_FAUCET_ADMIN_TOKEN`, `RT_FAUCET_ENABLED`) strictly on Vercel's **Production** environment.
- **Preview deployments:** Preview builds (`VERCEL_ENV=preview`) keep the faucet disabled automatically unless `RT_FAUCET_ALLOW_PREVIEW=true` is explicitly set with a **separate throwaway devnet keypair**. Never reuse the Production faucet key, the builder wallet (`GM432sJm…`), or the Railway keeper wallet (`HN94h9hW…`).
- **Never commit or print secrets:** Generate the dedicated devnet keypair locally, copy the JSON array into Vercel Secrets, delete the local file immediately, and never log the secret key, Upstash token, IP salt, admin token, or raw client IPs.

## Limits & economics

- **Grant per claim:** `0.08 SOL` + `25 mUSDC` in one atomic devnet transaction (simulated before send, confirmed after send, KV counters rolled back on any failure; sized to cover full market creation `~0.065 SOL` + LP deposit + trades).
- **ATA rent & reserve floor:** Recipient `mUSDC` ATA creation costs `0.00203928 SOL` (`2,039,280` lamports), counted in both per-claim cost (`~0.08209 SOL` max) and the reserve floor (`0.02704 SOL`, requiring `>= 0.10913 SOL` faucet balance to serve a full claim).
- **Aligned to pm-AMM faucet cap:** `40 claims × 25 mUSDC = 1,000 mUSDC`, matching a single grant from the third-party pm-AMM `mUSDC` faucet.
- **Per-wallet limit:** `1` claim per `24 hours` (`86,400 s`).
- **Per-IP limit:** `10` claims per UTC day (generous for judges sharing one Wi-Fi/NAT). Client IP is read **only** from Vercel's trusted headers (`x-vercel-forwarded-for` or `x-real-ip`), never from client-spoofable `x-forwarded-for`, and stored only as `HMAC-SHA256(ip, RT_FAUCET_IP_SALT)`.
- **Global daily cap:** Default `40` claims/day (`3.28 SOL` + `1,000 mUSDC` max/day), adjustable instantaneously via Upstash KV key `rt:faucet:v1:daily_cap` (`0..200`) with zero redeploy.
- **CORS:** `GET /api/faucet` is public (`Access-Control-Allow-Origin: *`); `POST /api/faucet` only accepts the production app origin (`https://resolution-trust.vercel.app`).

## No-redeploy kill switch & cap adjustment

Flip the kill switch or adjust the daily cap without redeploying Vercel in either of two ways:

1. **Upstash Data Browser:** set `rt:faucet:v1:disabled` to `"1"` to pause (delete key to resume), or set `rt:faucet:v1:daily_cap` to an integer `0..200`.
2. **Authenticated `curl` (header token only, constant-time compare, rate-limited at 5 failures / 15 min per IP):**
```bash
# Pause immediately
curl -sS -X POST https://resolution-trust.vercel.app/api/faucet \
  -H "Authorization: Bearer $RT_FAUCET_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"action":"disable"}'

# Resume
curl -sS -X POST https://resolution-trust.vercel.app/api/faucet \
  -H "Authorization: Bearer $RT_FAUCET_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"action":"enable"}'

# Adjust daily cap without redeploying (e.g., 25 claims/day)
curl -sS -X POST https://resolution-trust.vercel.app/api/faucet \
  -H "Authorization: Bearer $RT_FAUCET_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"action":"set_cap","dailyCap":25}'
```

## Live verification log (Solana devnet)

- **Date:** `2026-12-08 UTC`
- **Dedicated faucet public key:** `H6MJpkzo7RA8jwe5N6KHWYnC2BTfBJNaanJtLbBbTLMP`
- **Fresh wallet funded:** `CqWoZqfcCtdnkN5psyjnzTy8BDbixmbbM2v49rtjyepj` (`0 SOL / 0 mUSDC / no ATA` → **`0.06 SOL` + `25.00 mUSDC`**, `ataCreated: true`)
- **Confirmed devnet tx:** [`EswkjKxeQYtnrwVpbgqpKrPMVEaHjr3u92JkRYF6H6KYFezA7F6tbw5vSB9Nc8PMjKCNZZcdMQ7igk868EiuEPZ`](https://explorer.solana.com/tx/EswkjKxeQYtnrwVpbgqpKrPMVEaHjr3u92JkRYF6H6KYFezA7F6tbw5vSB9Nc8PMjKCNZZcdMQ7igk868EiuEPZ?cluster=devnet)
- **Abuse checks verified live on Production:**
  - Immediate 2nd claim for the same wallet returned **`HTTP 429`** (`retryAfterSecs: 86397`).
  - Cross-origin `POST` from `https://evil.example` returned **`HTTP 403`** with no `Access-Control-Allow-Origin` header.
  - `GET /api/faucet` and `/status` updated live to `status: "ready"`, `remaining: 39 / 40`, `solBalance: 4.9392`, `musdcBalance: 225`.
