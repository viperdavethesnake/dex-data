import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { PublicKey } from '@solana/web3.js';
import { parseTradeEventFromLogs } from '../../../../collectors/solana/swaps/parser_pumpfun.js';

const ADDRS = {
  mint: '11111111111111111111111111111111',
  user: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',
} as const;

const DISCRIMINATOR = createHash('sha256')
  .update('event:TradeEvent')
  .digest()
  .subarray(0, 8);

function pubkeyBytes(addr: string): Buffer {
  return Buffer.from(new PublicKey(addr).toBytes());
}

function encodeTradeEvent(e: {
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
}): Buffer {
  const buf = Buffer.allocUnsafe(129);
  let o = 0;
  DISCRIMINATOR.copy(buf, o); o += 8;
  pubkeyBytes(e.mint).copy(buf, o); o += 32;
  buf.writeBigUInt64LE(e.solAmount, o); o += 8;
  buf.writeBigUInt64LE(e.tokenAmount, o); o += 8;
  buf[o] = e.isBuy ? 1 : 0; o += 1;
  pubkeyBytes(e.user).copy(buf, o); o += 32;
  buf.writeBigInt64LE(e.timestamp, o); o += 8;
  buf.writeBigUInt64LE(e.virtualSolReserves, o); o += 8;
  buf.writeBigUInt64LE(e.virtualTokenReserves, o); o += 8;
  buf.writeBigUInt64LE(e.realSolReserves, o); o += 8;
  buf.writeBigUInt64LE(e.realTokenReserves, o);
  return buf;
}

const SAMPLE = {
  mint: ADDRS.mint,
  solAmount: 500_000_000n,       // 0.5 SOL
  tokenAmount: 1_000_000_000n,   // 1 token (9 decimals)
  isBuy: true,
  user: ADDRS.user,
  timestamp: 1_700_000_000n,
  virtualSolReserves: 30_000_000_000n,
  virtualTokenReserves: 793_100_000_000_000n,
  realSolReserves: 0n,
  realTokenReserves: 793_100_000_000_000n,
};

function makeLine(event: Parameters<typeof encodeTradeEvent>[0]): string {
  return `Program data: ${encodeTradeEvent(event).toString('base64')}`;
}

describe('parseTradeEventFromLogs (pump.fun)', () => {
  it('parses a valid buy TradeEvent', () => {
    const result = parseTradeEventFromLogs([makeLine(SAMPLE)]);
    expect(result).not.toBeNull();
    expect(result?.mint).toBe(ADDRS.mint);
    expect(result?.user).toBe(ADDRS.user);
    expect(result?.isBuy).toBe(true);
    expect(result?.solAmount).toBe(500_000_000n);
    expect(result?.tokenAmount).toBe(1_000_000_000n);
    expect(result?.virtualSolReserves).toBe(30_000_000_000n);
    expect(result?.realTokenReserves).toBe(793_100_000_000_000n);
  });

  it('parses a sell event (isBuy=false)', () => {
    const result = parseTradeEventFromLogs([makeLine({ ...SAMPLE, isBuy: false })]);
    expect(result?.isBuy).toBe(false);
  });

  it('returns null for empty logs', () => {
    expect(parseTradeEventFromLogs([])).toBeNull();
  });

  it('returns null when no Program data line exists', () => {
    expect(parseTradeEventFromLogs([
      'Program log: Instruction: Buy',
      'Program log: some other line',
    ])).toBeNull();
  });

  it('returns null for wrong discriminator', () => {
    const buf = Buffer.concat([Buffer.alloc(8, 0xff), Buffer.alloc(121, 0)]);
    expect(parseTradeEventFromLogs([
      `Program data: ${buf.toString('base64')}`,
    ])).toBeNull();
  });

  it('returns null for truncated payload', () => {
    const buf = Buffer.alloc(100); // less than 129
    DISCRIMINATOR.copy(buf);
    expect(parseTradeEventFromLogs([
      `Program data: ${buf.toString('base64')}`,
    ])).toBeNull();
  });

  it('ignores non-data lines and finds the event', () => {
    const result = parseTradeEventFromLogs([
      'Program log: some line',
      makeLine(SAMPLE),
    ]);
    expect(result?.mint).toBe(ADDRS.mint);
  });

  it('returns first matching event when multiple Program data lines exist', () => {
    const first = makeLine({ ...SAMPLE, solAmount: 111n });
    const second = makeLine({ ...SAMPLE, solAmount: 222n });
    const result = parseTradeEventFromLogs([first, second]);
    expect(result?.solAmount).toBe(111n);
  });
});
