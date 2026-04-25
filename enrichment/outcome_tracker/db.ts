import type { Pool } from 'pg';

export interface DueLaunch {
  launch_id: number;
  block_time: Date;
  token_address: string;
  pool_address: string;
  total_supply: string;
  decimals: number;
  mint_authority: string | null;
  t_offset_seconds: number;
  snapshot_time: Date;
}

export interface OutcomeRow {
  launch_id: number;
  t_offset_seconds: number;
  snapshot_time: Date;
  price_usd: string | null;
  liquidity_usd: string | null;
  top10_holder_pct: string | null;
  lp_still_present: boolean | null;
  is_rugged: boolean | null;
  raw_snapshot: unknown;
}

const DUE_QUERY = `
  SELECT
    l.launch_id::text           AS launch_id,
    l.block_time                AS block_time,
    l.token_address             AS token_address,
    l.pool_address              AS pool_address,
    COALESCE(l.total_supply::text, '0') AS total_supply,
    COALESCE(l.decimals, 6)     AS decimals,
    l.mint_authority            AS mint_authority,
    o.t_offset_seconds          AS t_offset_seconds,
    (l.block_time + (o.t_offset_seconds::text || ' seconds')::INTERVAL) AS snapshot_time
  FROM launches l
  CROSS JOIN (VALUES (60),(300),(3600),(86400)) AS o(t_offset_seconds)
  WHERE
    l.chain = 'solana'
    AND l.dex = 'pumpfun'
    AND l.block_time + (o.t_offset_seconds::text || ' seconds')::INTERVAL <= NOW()
    AND NOT EXISTS (
      SELECT 1 FROM launch_outcomes lo
      WHERE lo.launch_id = l.launch_id
        AND lo.t_offset_seconds = o.t_offset_seconds
    )
  ORDER BY snapshot_time ASC
  LIMIT $1
`;

export async function fetchDue(pool: Pool, limit = 50): Promise<DueLaunch[]> {
  const { rows } = await pool.query<{
    launch_id: string;
    block_time: Date;
    token_address: string;
    pool_address: string;
    total_supply: string;
    decimals: number;
    mint_authority: string | null;
    t_offset_seconds: number;
    snapshot_time: Date;
  }>(DUE_QUERY, [limit]);

  return rows.map(r => ({
    ...r,
    launch_id: parseInt(r.launch_id, 10),
  }));
}

export async function insertOutcome(pool: Pool, row: OutcomeRow): Promise<'inserted' | 'duplicate'> {
  const result = await pool.query(
    `INSERT INTO launch_outcomes
       (launch_id, t_offset_seconds, snapshot_time, computed_at,
        price_usd, liquidity_usd, top10_holder_pct,
        lp_still_present, is_rugged, raw_snapshot)
     VALUES ($1,$2,$3,NOW(),$4,$5,$6,$7,$8,$9)
     ON CONFLICT (launch_id, t_offset_seconds, snapshot_time) DO NOTHING`,
    [
      row.launch_id,
      row.t_offset_seconds,
      row.snapshot_time,
      row.price_usd,
      row.liquidity_usd,
      row.top10_holder_pct,
      row.lp_still_present,
      row.is_rugged,
      JSON.stringify(row.raw_snapshot),
    ],
  );
  return result.rowCount === 1 ? 'inserted' : 'duplicate';
}
