#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [[ ! -f ".env" ]]; then
  echo "Error: .env not found." >&2
  exit 1
fi

set -o allexport
source .env
set +o allexport

DB="${DATABASE_URL}"

echo "=== Launches with at least one outcome ==="
psql "$DB" -c "
  SELECT COUNT(DISTINCT launch_id) AS launches_with_outcomes
  FROM launch_outcomes;
"

echo "=== Outcome counts by t_offset ==="
psql "$DB" -c "
  SELECT
    t_offset_seconds,
    COUNT(*) AS outcomes,
    COUNT(price_usd) AS have_price,
    COUNT(liquidity_usd) AS have_liquidity,
    COUNT(top10_holder_pct) AS have_top10,
    SUM(CASE WHEN is_rugged THEN 1 ELSE 0 END) AS rugged_count
  FROM launch_outcomes
  GROUP BY t_offset_seconds
  ORDER BY t_offset_seconds;
"

echo "=== Launches missing all checkpoints (never snapshotted) ==="
psql "$DB" -c "
  SELECT COUNT(*) AS never_snapshotted
  FROM launches l
  WHERE l.chain = 'solana'
    AND NOT EXISTS (SELECT 1 FROM launch_outcomes lo WHERE lo.launch_id = l.launch_id);
"

echo "=== Oldest unprocessed due checkpoint ==="
psql "$DB" -c "
  SELECT
    l.launch_id,
    l.block_time,
    o.t_offset_seconds,
    l.block_time + (o.t_offset_seconds::text || ' seconds')::INTERVAL AS snapshot_time,
    NOW() - (l.block_time + (o.t_offset_seconds::text || ' seconds')::INTERVAL) AS overdue_by
  FROM launches l
  CROSS JOIN (VALUES (60),(300),(3600),(86400)) AS o(t_offset_seconds)
  WHERE
    l.chain = 'solana'
    AND l.block_time + (o.t_offset_seconds::text || ' seconds')::INTERVAL <= NOW()
    AND NOT EXISTS (
      SELECT 1 FROM launch_outcomes lo
      WHERE lo.launch_id = l.launch_id AND lo.t_offset_seconds = o.t_offset_seconds
    )
  ORDER BY snapshot_time ASC
  LIMIT 5;
"

echo "=== Recent outcomes (last 10) ==="
psql "$DB" -c "
  SELECT
    lo.launch_id,
    l.symbol,
    lo.t_offset_seconds,
    lo.snapshot_time,
    lo.price_usd,
    lo.liquidity_usd,
    lo.top10_holder_pct,
    lo.lp_still_present,
    lo.is_rugged
  FROM launch_outcomes lo
  JOIN launches l USING (launch_id)
  ORDER BY lo.computed_at DESC
  LIMIT 10;
"
