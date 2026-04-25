import { createHash } from 'node:crypto';
import { PublicKey } from '@solana/web3.js';

export const PUMPFUN_PROGRAM_ID = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';

const CREATE_DISCRIMINATOR: Buffer = createHash('sha256')
  .update('event:CreateEvent')
  .digest()
  .subarray(0, 8);

export interface CreateEvent {
  name: string;
  symbol: string;
  uri: string;
  mint: string;          // base58 — token mint address
  bondingCurve: string;  // base58 — bonding curve account (= pool_address)
  user: string;          // base58 — deployer wallet
}

function readString(buf: Buffer, offset: number): { value: string; next: number } {
  if (offset + 4 > buf.length) throw new RangeError('buffer underflow: string length');
  const len = buf.readUInt32LE(offset);
  const end = offset + 4 + len;
  if (end > buf.length) throw new RangeError('buffer underflow: string body');
  return { value: buf.toString('utf8', offset + 4, end), next: end };
}

function readPubkey(buf: Buffer, offset: number): { value: string; next: number } {
  const end = offset + 32;
  if (end > buf.length) throw new RangeError('buffer underflow: pubkey');
  return { value: new PublicKey(buf.subarray(offset, end)).toBase58(), next: end };
}

function decodeCreateEvent(buf: Buffer): CreateEvent {
  let offset = 0;

  const name = readString(buf, offset);
  offset = name.next;
  const symbol = readString(buf, offset);
  offset = symbol.next;
  const uri = readString(buf, offset);
  offset = uri.next;
  const mint = readPubkey(buf, offset);
  offset = mint.next;
  const bondingCurve = readPubkey(buf, offset);
  offset = bondingCurve.next;
  const user = readPubkey(buf, offset);

  return {
    name: name.value,
    symbol: symbol.value,
    uri: uri.value,
    mint: mint.value,
    bondingCurve: bondingCurve.value,
    user: user.value,
  };
}

/**
 * Scans Solana transaction log lines for a pump.fun CreateEvent.
 * Returns the decoded event or null if none is found.
 */
export function parseCreateEventFromLogs(logs: string[]): CreateEvent | null {
  for (const line of logs) {
    if (!line.startsWith('Program data: ')) continue;
    const b64 = line.slice('Program data: '.length).trim();
    const buf = Buffer.from(b64, 'base64');
    if (buf.length < 8) continue;
    if (!buf.subarray(0, 8).equals(CREATE_DISCRIMINATOR)) continue;
    try {
      return decodeCreateEvent(buf.subarray(8));
    } catch {
      // malformed payload — keep scanning
    }
  }
  return null;
}
