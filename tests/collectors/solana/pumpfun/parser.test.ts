import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { PublicKey } from '@solana/web3.js';
import { parseCreateEventFromLogs } from '../../../../collectors/solana/pumpfun/parser.js';

// Known valid Solana addresses used as test fixtures
const ADDRS = {
  mint: '11111111111111111111111111111111',
  bondingCurve: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  user: '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',
} as const;

const DISCRIMINATOR = createHash('sha256')
  .update('event:CreateEvent')
  .digest()
  .subarray(0, 8);

function borshStr(s: string): Buffer {
  const bytes = Buffer.from(s, 'utf8');
  const prefix = Buffer.allocUnsafe(4);
  prefix.writeUInt32LE(bytes.length, 0);
  return Buffer.concat([prefix, bytes]);
}

function borshPubkey(addr: string): Buffer {
  return Buffer.from(new PublicKey(addr).toBytes());
}

function encodeCreateEvent(e: {
  name: string;
  symbol: string;
  uri: string;
  mint: string;
  bondingCurve: string;
  user: string;
}): Buffer {
  return Buffer.concat([
    DISCRIMINATOR,
    borshStr(e.name),
    borshStr(e.symbol),
    borshStr(e.uri),
    borshPubkey(e.mint),
    borshPubkey(e.bondingCurve),
    borshPubkey(e.user),
  ]);
}

function makeLog(event: Parameters<typeof encodeCreateEvent>[0]): string {
  return `Program data: ${encodeCreateEvent(event).toString('base64')}`;
}

describe('parseCreateEventFromLogs', () => {
  it('parses a valid CreateEvent', () => {
    const result = parseCreateEventFromLogs([
      makeLog({ name: 'TestToken', symbol: 'TEST', uri: 'https://example.com/meta.json', ...ADDRS }),
    ]);
    expect(result).not.toBeNull();
    expect(result?.name).toBe('TestToken');
    expect(result?.symbol).toBe('TEST');
    expect(result?.uri).toBe('https://example.com/meta.json');
    expect(result?.mint).toBe(ADDRS.mint);
    expect(result?.bondingCurve).toBe(ADDRS.bondingCurve);
    expect(result?.user).toBe(ADDRS.user);
  });

  it('returns null for empty logs', () => {
    expect(parseCreateEventFromLogs([])).toBeNull();
  });

  it('returns null when no Program data line exists', () => {
    expect(parseCreateEventFromLogs([
      'Program log: Instruction: Create',
      'Program log: some other line',
    ])).toBeNull();
  });

  it('returns null for wrong discriminator', () => {
    const buf = Buffer.concat([
      Buffer.alloc(8, 0xff),
      borshStr('x'), borshStr('X'), borshStr(''),
      Buffer.alloc(32), Buffer.alloc(32), Buffer.alloc(32),
    ]);
    expect(parseCreateEventFromLogs([
      `Program data: ${buf.toString('base64')}`,
    ])).toBeNull();
  });

  it('ignores non-Program-data lines before the event', () => {
    const result = parseCreateEventFromLogs([
      'Program log: Instruction: Create',
      makeLog({ name: 'Foo', symbol: 'F', uri: '', ...ADDRS }),
    ]);
    expect(result?.name).toBe('Foo');
  });

  it('returns the first matching event when multiple Program data lines exist', () => {
    const result = parseCreateEventFromLogs([
      makeLog({ name: 'First', symbol: 'F', uri: '', ...ADDRS }),
      makeLog({ name: 'Second', symbol: 'S', uri: '', ...ADDRS }),
    ]);
    expect(result?.name).toBe('First');
  });

  it('skips a truncated Program data line and continues', () => {
    const result = parseCreateEventFromLogs([
      'Program data: AAAA',  // too short to contain discriminator + fields
      makeLog({ name: 'Valid', symbol: 'V', uri: '', ...ADDRS }),
    ]);
    expect(result?.name).toBe('Valid');
  });
});
