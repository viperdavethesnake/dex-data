import type { Pool } from 'pg';
import { log } from '../../../lib/logger.js';

export interface TokenInfo {
  poolAddress: string;
  tokenAddress: string;
  dex: string;
  decimals: number;
}

export class PoolTracker {
  // Keyed by token_address (not pool_address) because:
  // - pump.fun TradeEvent carries mint, not bondingCurve
  // - CPMM SwapEvent carries input_mint/output_mint, not pool_id
  private tokenMap = new Map<string, TokenInfo>();

  async refresh(dbPool: Pool): Promise<void> {
    const { rows } = await dbPool.query<{
      pool_address: string;
      token_address: string;
      dex: string;
      decimals: number;
    }>(
      `SELECT pool_address, token_address, dex, COALESCE(decimals, 6) AS decimals
       FROM launches
       WHERE chain = 'solana'`,
    );

    this.tokenMap.clear();
    for (const r of rows) {
      this.tokenMap.set(r.token_address, {
        poolAddress: r.pool_address,
        tokenAddress: r.token_address,
        dex: r.dex,
        decimals: r.decimals,
      });
    }
    log.info('pool_tracker_refreshed', { tracked_tokens: this.tokenMap.size });
  }

  startAutoRefresh(dbPool: Pool, intervalMs = 60_000): void {
    setInterval(() => {
      void this.refresh(dbPool).catch((err: unknown) => {
        log.error('pool_tracker_refresh_failed', { err: String(err) });
      });
    }, intervalMs);
  }

  isTracked(tokenAddress: string): boolean {
    return this.tokenMap.has(tokenAddress);
  }

  get(tokenAddress: string): TokenInfo | undefined {
    return this.tokenMap.get(tokenAddress);
  }

  size(): number {
    return this.tokenMap.size;
  }
}
