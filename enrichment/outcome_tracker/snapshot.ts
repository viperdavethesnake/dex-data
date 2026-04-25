import { Connection, PublicKey } from '@solana/web3.js';
import { getSolPriceUsd } from '../../lib/sol_price.js';
import type { DueLaunch } from './db.js';

// ---------------------------------------------------------------------------
// Retry helper
// ---------------------------------------------------------------------------

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  const delays = [500, 1000];
  let lastErr: unknown;
  for (let i = 0; i < maxAttempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (i < maxAttempts - 1) {
        await new Promise(r => setTimeout(r, delays[i] ?? 1000));
      }
    }
  }
  throw lastErr;
}

// SOL/USD price delegated to shared lib/sol_price.ts (30s TTL cache)
export { getSolPriceUsd as fetchSolPriceUsd } from '../../lib/sol_price.js';

// ---------------------------------------------------------------------------
// Bonding curve reader
// Pump.fun bonding curve account layout (Anchor, little-endian u64):
//   bytes  0- 7  discriminator
//   bytes  8-15  virtual_token_reserves  (u64)
//   bytes 16-23  virtual_sol_reserves    (u64)
//   bytes 24-31  real_token_reserves     (u64)
//   bytes 32-39  real_sol_reserves       (u64)
//   bytes 40-47  token_total_supply      (u64)
//   byte  48      complete               (bool)
//
// Offsets are unverified against upstream source — see README caveats.
// ---------------------------------------------------------------------------

export interface BondingCurveInfo {
  virtualTokenReserves: bigint;
  virtualSolReserves: bigint;
  realSolReserves: bigint;
  complete: boolean;
}

const REAL_SOL_SANITY_CAP = 1_000n * 1_000_000_000n; // 1000 SOL in lamports

export async function readBondingCurve(
  connection: Connection,
  poolAddress: string,
): Promise<BondingCurveInfo | null> {
  return withRetry(async () => {
    const pubkey = new PublicKey(poolAddress);
    const info = await connection.getAccountInfo(pubkey);
    if (!info) return null;

    const data = info.data;
    if (data.length < 49) return null;

    const virtualTokenReserves = data.readBigUInt64LE(8);
    const virtualSolReserves = data.readBigUInt64LE(16);
    const realSolReserves = data.readBigUInt64LE(32);
    const completeByte = data[48];
    const complete = completeByte === 1;

    // Sanity check: real SOL above 1000 SOL likely means bad offset read
    if (realSolReserves > REAL_SOL_SANITY_CAP) return null;

    return { virtualTokenReserves, virtualSolReserves, realSolReserves, complete };
  });
}

export function computePriceUsd(
  curve: BondingCurveInfo,
  decimals: number,
  solPriceUsd: number,
): string | null {
  if (curve.virtualTokenReserves === 0n) return null;
  const solReservesDecimal = Number(curve.virtualSolReserves) / 1e9;
  const tokenReservesDecimal = Number(curve.virtualTokenReserves) / Math.pow(10, decimals);
  const priceSolPerToken = solReservesDecimal / tokenReservesDecimal;
  return (priceSolPerToken * solPriceUsd).toFixed(12);
}

export function computeLiquidityUsd(
  curve: BondingCurveInfo,
  solPriceUsd: number,
): string {
  const realSolDecimal = Number(curve.realSolReserves) / 1e9;
  // × 2 for both sides of the AMM pair
  return (realSolDecimal * solPriceUsd * 2).toFixed(4);
}

// ---------------------------------------------------------------------------
// Top-10 holder concentration  (getTokenLargestAccounts)
// ---------------------------------------------------------------------------

export async function fetchTop10HolderPct(
  connection: Connection,
  tokenAddress: string,
  totalSupplyStr: string,
): Promise<string | null> {
  return withRetry(async () => {
    const pubkey = new PublicKey(tokenAddress);
    const result = await connection.getTokenLargestAccounts(pubkey);
    const accounts = result.value.slice(0, 10);
    if (accounts.length === 0) return null;

    const totalSupply = BigInt(totalSupplyStr || '0');
    if (totalSupply === 0n) return null;

    const top10Sum = accounts.reduce((acc, a) => acc + BigInt(a.amount), 0n);
    // (sum / total) × 100, two decimal places via integer math
    const pct = Number((top10Sum * 10000n) / totalSupply) / 100;
    return Math.min(pct, 100).toFixed(2);
  });
}

// ---------------------------------------------------------------------------
// Main snapshot builder
// ---------------------------------------------------------------------------

export interface SnapshotResult {
  price_usd: string | null;
  liquidity_usd: string | null;
  top10_holder_pct: string | null;
  lp_still_present: boolean | null;
  is_rugged: boolean | null;
  raw_snapshot: Record<string, unknown>;
}

export async function buildSnapshot(
  connection: Connection,
  launch: DueLaunch,
  solPriceUsd: number,
): Promise<SnapshotResult> {
  const raw: Record<string, unknown> = {
    captured_at: new Date().toISOString(),
    sol_price_usd: solPriceUsd,
  };

  // Bonding curve
  const curve = await readBondingCurve(connection, launch.pool_address).catch(() => null);
  raw['bonding_curve'] = curve
    ? {
        virtualTokenReserves: curve.virtualTokenReserves.toString(),
        virtualSolReserves: curve.virtualSolReserves.toString(),
        realSolReserves: curve.realSolReserves.toString(),
        complete: curve.complete,
      }
    : null;

  const lpStillPresent = curve !== null && !curve.complete;
  // is_rugged = LP no longer present.
  // NOTE: graduated tokens (bonding curve complete + migrated to Raydium) will
  // also show lp_still_present=false here. This is a known false positive.
  // See README for details.
  const isRugged = !lpStillPresent;

  let priceUsd: string | null = null;
  let liquidityUsd: string | null = null;

  if (curve !== null) {
    priceUsd = computePriceUsd(curve, launch.decimals, solPriceUsd);
    liquidityUsd = computeLiquidityUsd(curve, solPriceUsd);
  }

  raw['price_usd'] = priceUsd;
  raw['liquidity_usd'] = liquidityUsd;

  // Top-10 holder pct
  const top10 = await fetchTop10HolderPct(
    connection,
    launch.token_address,
    launch.total_supply,
  ).catch(() => null);
  raw['top10_holder_pct'] = top10;

  return {
    price_usd: priceUsd,
    liquidity_usd: liquidityUsd,
    top10_holder_pct: top10,
    lp_still_present: lpStillPresent,
    is_rugged: isRugged,
    raw_snapshot: raw,
  };
}
