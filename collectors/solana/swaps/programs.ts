import { createHash } from 'node:crypto';

export const PROGRAMS = {
  PUMPFUN: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',
  RAYDIUM_CPMM: 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C',
} as const;

// WSOL and USDC mints — used to identify the paired asset in CPMM swaps
export const WSOL_MINT = 'So11111111111111111111111111111112';
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

function disc(name: string): Buffer {
  return createHash('sha256').update(name).digest().subarray(0, 8);
}

export const DISCRIMINATORS = {
  PUMPFUN_TRADE: disc('event:TradeEvent'),
  CPMM_SWAP: disc('event:SwapEvent'),
} as const;
