# Resolution Receipts — External Creator Devnet Invite

> **Test money only — zero real value.** Everything runs on **Solana devnet** using free devnet `SOL` and mock `mUSDC`. Do **not** use real SOL or real USDC.

---

## Target external testers (already funded on devnet)

These three non-team wallets already traded on `At9vQNAeLftU52xckPA5CcChaEZx45cQu8dBnPAgjkSo` (logged in [docs/group-run.md](group-run.md)) and already hold devnet `SOL` plus `995–997` test `mUSDC`:

1. `DKVE1481XxA9EariYj28FdyKCkTzEhHTu4DMY15DMX6d` (`997 mUSDC` remaining after `1Tw3foA3…`)
2. `6LeK4j8MsXqSn2fdKFXBrPia8BdSedU61t2RsYTxExsX` (`996 mUSDC` remaining after `3Gi9S26C…`)
3. `DCMcLBiyQLD44kWCTTwiaTbVQrRTkY1sJdUCGJB2xVTW` (`995 mUSDC` remaining after `25sGoqUs…`)

---

## 3-minute steps to create your own self-settling devnet market

1. **Open `/create`:** <https://resolution-trust.vercel.app/create>
2. **Connect your devnet wallet** (top right — the same Solflare Devnet or browser Throwaway wallet you already funded).
3. **Configure a simple `SOL/USD` market:**
   - **Asset:** `SOL/USD`
   - **Threshold:** leave `At the current price` (or pick `1% above` / `1% below` / custom strike)
   - **Event time:** pick `In 10 minutes` (or a custom UTC time at least 10 minutes ahead)
   - Open **"Settings you can leave alone"** and set:
     - **Settlement window (seconds):** `1800` (30 minutes — plenty of room for the Railway keeper to settle; or `300` for faster 5-minute settlement)
     - **Initial liquidity (test mUSDC):** `10`
4. **Check the live preview before signing:**
   - Verify the **Rule-hash seal preview** shows the exact question, rules text, `Rules SHA-256`, and `Sources SHA-256`.
5. **Publish & seed liquidity:**
   - Click **Commit rule & create market** and approve the devnet transactions (create market + deposit `10 mUSDC` liquidity).
   - You will land on your new `/market/<address>` page — the live Railway keeper (`HN94h9hW…`) will automatically watch and settle it after your event time.
6. **Send back:**
   - Your new **market URL** (or market address), plus the **create tx** and **deposit tx** signatures (or Explorer links) and any feedback on the create flow!

---

## Copy-paste DM for the 3 Telegram testers

```text
Hey! Thanks again for testing a trade on Resolution Receipts — since your devnet wallet already has test SOL and ~995 test mUSDC, would you mind trying the 2-minute market creation flow too? Still 100% free devnet test money (zero real value).

1. Open: https://resolution-trust.vercel.app/create
2. Connect the same devnet wallet
3. Keep SOL/USD, pick "In 10 minutes", open "Settings you can leave alone" -> set Settlement window to 1800 (30 min) and Liquidity to 10 mUSDC
4. Check the Rule-hash seal preview (SHA-256 hashes)
5. Click "Commit rule & create market" and approve the devnet txs
6. Send me the new market link (and let me know if anything felt unclear or broke)! Our live Railway keeper will automatically settle it after the timer ends.
```
