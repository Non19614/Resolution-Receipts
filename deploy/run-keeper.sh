#!/usr/bin/env bash
# Runs the public keeper forever on an always-on host (that does not sleep), restarting it if it exits.
# Secrets NEVER live in the repository or image — set them as host secrets:
#   RT_KEEPER_KEY_JSON   (Solana keypair JSON array) OR RT_WALLET=/run/secrets/keeper.json
#   RT_RPC_URL           (dedicated devnet RPC URL, e.g. Helius/QuickNode/Alchemy — query keys redacted from logs)
#   RT_RPC_FALLBACK      (optional fallback devnet RPC, defaults to https://api.devnet.solana.com)
# Put ONLY the keeper's PUBLIC key in config/keepers.json so the app counts its settlements.
set -euo pipefail
cd "$(dirname "$0")/.."
export RT_RPC_FALLBACK="${RT_RPC_FALLBACK:-https://api.devnet.solana.com}"
# Hosts that only offer environment secrets: put the keypair JSON array in RT_KEEPER_KEY_JSON; it is written to a private temp file (never printed).
if [ -z "${RT_WALLET:-}" ] && [ -n "${RT_KEEPER_KEY_JSON:-}" ]; then
  umask 077
  RT_WALLET="$(mktemp "${TMPDIR:-/tmp}/rt-keeper.XXXXXX")"
  printf '%s' "$RT_KEEPER_KEY_JSON" > "$RT_WALLET"
  unset RT_KEEPER_KEY_JSON
  trap 'rm -f "$RT_WALLET"' EXIT
  export RT_WALLET
fi
: "${RT_WALLET:?set RT_WALLET to the path of the keeper keypair file on this host (or RT_KEEPER_KEY_JSON)}"
[ -f "$RT_WALLET" ] || { echo "no keypair file at $RT_WALLET" >&2; exit 1; }
chmod 600 "$RT_WALLET" 2>/dev/null || true
LOG="${KEEPER_LOG:-keeper.jsonl}"
while true; do
  echo "$(date -u +%FT%TZ) starting keeper (wallet $(basename "$RT_WALLET"), log $LOG)"
  npx tsx src/cli/keeper.ts --log "$LOG" --interval 2 --discover 15 || echo "$(date -u +%FT%TZ) keeper exited with $?; restarting in 5s"
  sleep 5
done
