#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "Starting database..."
docker compose up -d db

echo "Waiting for healthcheck to pass..."
until docker inspect --format='{{.State.Health.Status}}' dex-data-db 2>/dev/null | grep -q "^healthy$"; do
    printf '.'
    sleep 1
done
echo ""
echo "Database is healthy and ready."
