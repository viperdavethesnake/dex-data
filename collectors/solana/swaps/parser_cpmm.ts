import { PublicKey } from '@solana/web3.js';
import { DISCRIMINATORS } from './programs.js';

// Anchor SwapEvent layout (confirmed from raydium-cp-swap/programs/cp-swap/src/states/events.rs):
//   bytes   0-  7  discriminator (sha256("event:SwapEvent")[0..8])
//   bytes   8- 39  pool_id               (Pubkey, 32 bytes)
//   bytes  40- 47  input_vault_before    (u64 LE)
//   bytes  48- 55  output_vault_before   (u64 LE)
//   bytes  56- 63  input_amount          (u64 LE)
//   bytes  64- 71  output_amount         (u64 LE)
//   bytes  72- 79  input_transfer_fee    (u64 LE)
//   bytes  80- 87  output_transfer_fee   (u64 LE)
//   byte   88       base_input           (bool)
//   bytes  89-120  input_mint            (Pubkey, 32 bytes)
//   bytes 121-152  output_mint           (Pubkey, 32 bytes)
//   bytes 153-160  trade_fee             (u64 LE)
//   bytes 161-168  creator_fee           (u64 LE)
//   byte  169       creator_fee_on_input (bool)
//   Total: 170 bytes

const MIN_PAYLOAD = 170;
const PREFIX = 'Program data: ';

export interface CpmmSwapEvent {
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
}

export function parseCpmmSwapFromLogs(logs: string[]): CpmmSwapEvent | null {
  for (const line of logs) {
    if (!line.startsWith(PREFIX)) continue;

    let data: Buffer;
    try {
      data = Buffer.from(line.slice(PREFIX.length), 'base64');
    } catch {
      continue;
    }

    if (data.length < MIN_PAYLOAD) continue;
    if (!data.subarray(0, 8).equals(DISCRIMINATORS.CPMM_SWAP)) continue;

    let o = 8;
    const poolId = new PublicKey(data.subarray(o, o + 32)).toBase58(); o += 32;
    const inputVaultBefore = data.readBigUInt64LE(o); o += 8;
    const outputVaultBefore = data.readBigUInt64LE(o); o += 8;
    const inputAmount = data.readBigUInt64LE(o); o += 8;
    const outputAmount = data.readBigUInt64LE(o); o += 8;
    const inputTransferFee = data.readBigUInt64LE(o); o += 8;
    const outputTransferFee = data.readBigUInt64LE(o); o += 8;
    const baseInput = data[o] === 1; o += 1;
    const inputMint = new PublicKey(data.subarray(o, o + 32)).toBase58(); o += 32;
    const outputMint = new PublicKey(data.subarray(o, o + 32)).toBase58(); o += 32;
    const tradeFee = data.readBigUInt64LE(o); o += 8;
    const creatorFee = data.readBigUInt64LE(o); o += 8;
    const creatorFeeOnInput = data[o] === 1;

    return {
      poolId, inputVaultBefore, outputVaultBefore,
      inputAmount, outputAmount, inputTransferFee, outputTransferFee,
      baseInput, inputMint, outputMint,
      tradeFee, creatorFee, creatorFeeOnInput,
    };
  }
  return null;
}
