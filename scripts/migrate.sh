#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

DBMATE="${HOME}/.local/bin/dbmate"

if [[ ! -x "$DBMATE" ]]; then
    echo "Error: dbmate not found at $DBMATE" >&2
    echo "Run: curl -fsSL -o ~/.local/bin/dbmate https://github.com/amacneil/dbmate/releases/latest/download/dbmate-linux-amd64 && chmod +x ~/.local/bin/dbmate" >&2
    exit 1
fi

if [[ ! -f ".env" ]]; then
    echo "Error: .env not found. Copy .env.example to .env and fill in values." >&2
    exit 1
fi

set -o allexport
source .env
set +o allexport

echo "Running migrations..."
"$DBMATE" --migrations-dir db/migrations up
echo "Migrations complete."
