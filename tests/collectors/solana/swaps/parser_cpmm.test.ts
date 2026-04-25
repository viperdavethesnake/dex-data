import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { PublicKey } from '@solana/web3.js';
import { parseCpmmSwapFromLogs } from '../../../../collectors/solana/swaps/parser_cpmm.js';

const ADDRS = {
  pool: '11111111111111111111111111111111',
  inputMint: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  outputMint: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',
} as const;

const DISCRIMINATOR = createHash('sha256')
  .update('event:SwapEvent')
  .digest()
  .subarray(0, 8);

function pubkeyBytes(addr: string): Buffer {
  return Buffer.from(new PublicKey(addr).toBytes());
}

function encodeCpmmSwap(e: {
  poolId: string;
  inputVaultBefore: bigint;
  outputVaultBefore: bigint;
  inputAmount: bigint;
  outputAmount: bigint;
  inputTransferFee: bigint;
  outputTransferFee: bigint;
  baseInput: boolean;
  inputMint: string;
  outputMint: string;
  tradeFee: bigint;
  creatorFee: bigint;
  creatorFeeOnInput: boolean;
}): Buffer {
  const buf = Buffer.allocUnsafe(170);
  let o = 0;
  DISCRIMINATOR.copy(buf, o); o += 8;
  pubkeyBytes(e.poolId).copy(buf, o); o += 32;
  buf.writeBigUInt64LE(e.inputVaultBefore, o); o += 8;
  buf.writeBigUInt64LE(e.outputVaultBefore, o); o += 8;
  buf.writeBigUInt64LE(e.inputAmount, o); o += 8;
  buf.writeBigUInt64LE(e.outputAmount, o); o += 8;
  buf.writeBigUInt64LE(e.inputTransferFee, o); o += 8;
  buf.writeBigUInt64LE(e.outputTransferFee, o); o += 8;
  buf[o] = e.baseInput ? 1 : 0; o += 1;
  pubkeyBytes(e.inputMint).copy(buf, o); o += 32;
  pubkeyBytes(e.outputMint).copy(buf, o); o += 32;
  buf.writeBigUInt64LE(e.tradeFee, o); o += 8;
  buf.writeBigUInt64LE(e.creatorFee, o); o += 8;
  buf[o] = e.creatorFeeOnInput ? 1 : 0;
  return buf;
}

const SAMPLE = {
  poolId: ADDRS.pool,
  inputVaultBefore: 1_000_000_000n,
  outputVaultBefore: 30_000_000_000n,
  inputAmount: 500_000_000n,
  outputAmount: 10_000_000n,
  inputTransferFee: 0n,
  outputTransferFee: 0n,
  baseInput: true,
  inputMint: ADDRS.inputMint,
  outputMint: ADDRS.outputMint,
  tradeFee: 2_500n,
  creatorFee: 0n,
  creatorFeeOnInput: false,
};

function makeLine(e: Parameters<typeof encodeCpmmSwap>[0]): string {
  return `Program data: ${encodeCpmmSwap(e).toString('base64')}`;
}

describe('parseCpmmSwapFromLogs (Raydium CPMM)', () => {
  it('parses a valid SwapEvent', () => {
    const result = parseCpmmSwapFromLogs([makeLine(SAMPLE)]);
    expect(result).not.toBeNull();
    expect(result?.poolId).toBe(ADDRS.pool);
    expect(result?.inputMint).toBe(ADDRS.inputMint);
    expect(result?.outputMint).toBe(ADDRS.outputMint);
    expect(result?.inputAmount).toBe(500_000_000n);
    expect(result?.outputAmount).toBe(10_000_000n);
    expect(result?.baseInput).toBe(true);
    expect(result?.tradeFee).toBe(2_500n);
  });

  it('parses base_input=false correctly', () => {
    const result = parseCpmmSwapFromLogs([makeLine({ ...SAMPLE, baseInput: false })]);
    expect(result?.baseInput).toBe(false);
  });

  it('returns null for empty logs', () => {
    expect(parseCpmmSwapFromLogs([])).toBeNull();
  });

  it('returns null for wrong discriminator', () => {
    const buf = Buffer.concat([Buffer.alloc(8, 0xab), Buffer.alloc(162, 0)]);
    expect(parseCpmmSwapFromLogs([`Program data: ${buf.toString('base64')}`])).toBeNull();
  });

  it('returns null for truncated payload', () => {
    const buf = Buffer.alloc(100); // less than 170
    DISCRIMINATOR.copy(buf);
    expect(parseCpmmSwapFromLogs([`Program data: ${buf.toString('base64')}`])).toBeNull();
  });

  it('ignores non-data lines and finds the event', () => {
    const result = parseCpmmSwapFromLogs([
      'Program log: Instruction: Swap',
      makeLine(SAMPLE),
    ]);
    expect(result?.poolId).toBe(ADDRS.pool);
  });

  it('returns first matching event when multiple Program data lines exist', () => {
    const first = makeLine({ ...SAMPLE, inputAmount: 111n });
    const second = makeLine({ ...SAMPLE, inputAmount: 222n });
    expect(parseCpmmSwapFromLogs([first, second])?.inputAmount).toBe(111n);
  });
});
