import { log } from './logger.js';

interface CoinGeckoResponse {
  solana?: { usd?: number };
}

let cachedPrice: number | null = null;
let cacheTime = 0;
const TTL_MS = 30_000;

export async function getSolPriceUsd(): Promise<number> {
  if (cachedPrice !== null && Date.now() - cacheTime < TTL_MS) {
    return cachedPrice;
  }

  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd',
    );
    if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);
    const body = (await res.json()) as CoinGeckoResponse;
    const price = body?.solana?.usd;
    if (typeof price !== 'number' || price <= 0) throw new Error('CoinGecko: invalid price value');

    cachedPrice = price;
    cacheTime = Date.now();
    return price;
  } catch (err) {
    if (cachedPrice !== null) {
      const staleSecs = Math.round((Date.now() - cacheTime) / 1000);
      log.warn('sol_price_stale', { err: String(err), stale_seconds: staleSecs, using: cachedPrice });
      return cachedPrice;
    }
    throw err;
  }
}
