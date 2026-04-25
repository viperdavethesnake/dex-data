#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

CHAIN="${1:-}"
DEX="${2:-}"

if [[ -z "$CHAIN" || -z "$DEX" ]]; then
  echo "Usage: $0 <chain> <dex>" >&2
  echo "" >&2
  echo "Supported collectors:" >&2
  echo "  solana     pumpfun" >&2
  echo "  solana     swaps" >&2
  echo "  enrichment outcomes" >&2
  exit 1
fi

if [[ ! -f ".env" ]]; then
  echo "Error: .env not found. Copy .env.example to .env and fill in values." >&2
  exit 1
fi

set -o allexport
source .env
set +o allexport

case "${CHAIN}/${DEX}" in
  solana/pumpfun)
    exec pnpm tsx collectors/solana/pumpfun/index.ts
    ;;
  solana/swaps)
    exec pnpm tsx collectors/solana/swaps/index.ts
    ;;
  enrichment/outcomes)
    exec pnpm tsx enrichment/outcome_tracker/index.ts
    ;;
  *)
    echo "Error: collector for ${CHAIN}/${DEX} is not implemented yet." >&2
    exit 1
    ;;
esac
