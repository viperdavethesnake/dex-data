import { PublicKey } from '@solana/web3.js';
import { DISCRIMINATORS } from './programs.js';

// Anchor TradeEvent layout (confirmed from pumpdotfun-sdk IDL):
//   bytes   0-  7  discriminator (sha256("event:TradeEvent")[0..8])
//   bytes   8- 39  mint           (Pubkey, 32 bytes)
//   bytes  40- 47  solAmount      (u64 LE, lamports)
//   bytes  48- 55  tokenAmount    (u64 LE, raw token units)
//   byte   56       isBuy         (bool)
//   bytes  57- 88  user           (Pubkey, 32 bytes)
//   bytes  89- 96  timestamp      (i64 LE, unix seconds)
//   bytes  97-104  virtualSolReserves   (u64 LE)
//   bytes 105-112  virtualTokenReserves (u64 LE)
//   bytes 113-120  realSolReserves      (u64 LE)
//   bytes 121-128  realTokenReserves    (u64 LE)
//   Total: 129 bytes

const MIN_PAYLOAD = 129;
const PREFIX = 'Program data: ';

export interface PumpfunTradeEvent {
  mint: string;
  solAmount: bigint;
  tokenAmount: bigint;
  isBuy: boolean;
  user: string;
  timestamp: bigint;
  virtualSolReserves: bigint;
  virtualTokenReserves: bigint;
  realSolReserves: bigint;
  realTokenReserves: bigint;
}

export function parseTradeEventFromLogs(logs: string[]): PumpfunTradeEvent | null {
  for (const line of logs) {
    if (!line.startsWith(PREFIX)) continue;

    let data: Buffer;
    try {
      data = Buffer.from(line.slice(PREFIX.length), 'base64');
    } catch {
      continue;
    }

    if (data.length < MIN_PAYLOAD) continue;
    if (!data.subarray(0, 8).equals(DISCRIMINATORS.PUMPFUN_TRADE)) continue;

    let o = 8;
    const mint = new PublicKey(data.subarray(o, o + 32)).toBase58(); o += 32;
    const solAmount = data.readBigUInt64LE(o); o += 8;
    const tokenAmount = data.readBigUInt64LE(o); o += 8;
    const isBuy = data[o] === 1; o += 1;
    const user = new PublicKey(data.subarray(o, o + 32)).toBase58(); o += 32;
    const timestamp = data.readBigInt64LE(o); o += 8;
    const virtualSolReserves = data.readBigUInt64LE(o); o += 8;
    const virtualTokenReserves = data.readBigUInt64LE(o); o += 8;
    const realSolReserves = data.readBigUInt64LE(o); o += 8;
    const realTokenReserves = data.readBigUInt64LE(o);

    return {
      mint, solAmount, tokenAmount, isBuy, user, timestamp,
      virtualSolReserves, virtualTokenReserves, realSolReserves, realTokenReserves,
    };
  }
  return null;
}
