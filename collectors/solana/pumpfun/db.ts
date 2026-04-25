import type { Pool } from 'pg';
import type { CreateEvent } from './parser.js';

export interface LaunchRow {
  event: CreateEvent;
  txHash: string;
  slot: number;
  blockTime: number;          // unix seconds
  totalSupply: bigint;
  decimals: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  rawEvent: unknown;
}

export async function insertLaunch(
  pool: Pool,
  row: LaunchRow,
): Promise<'inserted' | 'duplicate'> {
  const blockTimeTs = new Date(row.blockTime * 1000).toISOString();

  const result = await pool.query(
    `INSERT INTO launches (
      chain, dex, pool_address, token_address, paired_asset,
      block_number, block_time, tx_hash,
      name, symbol,
      decimals, total_supply,
      initial_token_in_pool, initial_paired_in_pool,
      mint_authority, freeze_authority,
      has_transfer_hook,
      deployer_address,
      raw_event
    ) VALUES (
      'solana', 'pumpfun', $1, $2, 'SOL',
      $3, $4, $5,
      $6, $7,
      $8, $9,
      $10, '0',
      $11, $12,
      false,
      $13,
      $14
    )
    ON CONFLICT (chain, pool_address) DO NOTHING`,
    [
      row.event.bondingCurve,        // $1  pool_address
      row.event.mint,                // $2  token_address
      row.slot,                      // $3  block_number
      blockTimeTs,                   // $4  block_time
      row.txHash,                    // $5  tx_hash
      row.event.name,                // $6  name
      row.event.symbol,              // $7  symbol
      row.decimals,                  // $8  decimals
      row.totalSupply.toString(),    // $9  total_supply
      row.totalSupply.toString(),    // $10 initial_token_in_pool (all tokens minted to bonding curve)
      row.mintAuthority,             // $11 mint_authority (null = no further minting possible)
      row.freezeAuthority,           // $12 freeze_authority
      row.event.user,                // $13 deployer_address
      JSON.stringify(row.rawEvent),  // $14 raw_event
    ],
  );

  return (result.rowCount ?? 0) > 0 ? 'inserted' : 'duplicate';
}
