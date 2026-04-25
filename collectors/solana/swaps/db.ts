import type { Pool } from 'pg';

export interface SwapRow {
  chain: string;
  dex: string;
  poolAddress: string;
  tokenAddress: string;
  blockNumber: number;
  blockTime: Date;
  txHash: string;
  eventIndex: number;
  traderAddress: string;
  side: 'buy' | 'sell';
  tokenAmount: bigint;
  pairedAmount: bigint;
  priceUsd: string | null;
  volumeUsd: string | null;
  poolTokenReserveAfter: bigint | null;
  poolPairedReserveAfter: bigint | null;
  rawEvent: unknown;
}

export async function insertSwap(dbPool: Pool, row: SwapRow): Promise<'inserted' | 'duplicate'> {
  const result = await dbPool.query(
    `INSERT INTO swaps
       (chain, dex, pool_address, token_address,
        block_number, block_time, detected_at, tx_hash, event_index,
        trader_address, side, token_amount, paired_amount,
        price_usd, volume_usd,
        pool_token_reserve_after, pool_paired_reserve_after,
        raw_event)
     VALUES ($1,$2,$3,$4,$5,$6,NOW(),$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
     ON CONFLICT (chain, tx_hash, event_index, block_time) DO NOTHING`,
    [
      row.chain, row.dex, row.poolAddress, row.tokenAddress,
      row.blockNumber, row.blockTime, row.txHash, row.eventIndex,
      row.traderAddress, row.side,
      row.tokenAmount.toString(), row.pairedAmount.toString(),
      row.priceUsd, row.volumeUsd,
      row.poolTokenReserveAfter?.toString() ?? null,
      row.poolPairedReserveAfter?.toString() ?? null,
      JSON.stringify(row.rawEvent),
    ],
  );
  return result.rowCount === 1 ? 'inserted' : 'duplicate';
}
