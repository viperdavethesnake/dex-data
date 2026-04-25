import { config } from 'dotenv';
import WebSocket from 'ws';
import { Connection } from '@solana/web3.js';
import { log } from '../../../lib/logger.js';
import { pool as dbPool } from '../../../lib/pool.js';
import { getSolPriceUsd } from '../../../lib/sol_price.js';
import { PROGRAMS, WSOL_MINT, USDC_MINT } from './programs.js';
import { PoolTracker } from './pool_tracker.js';
import { parseTradeEventFromLogs } from './parser_pumpfun.js';
import { parseCpmmSwapFromLogs } from './parser_cpmm.js';
import { insertSwap } from './db.js';
import type { SwapRow } from './db.js';

config();

const HELIUS_API_KEY = process.env['HELIUS_API_KEY'];
if (!HELIUS_API_KEY) {
  log.error('startup_failed', { reason: 'HELIUS_API_KEY not set' });
  process.exit(1);
}

const WS_URL = `wss://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`;
const HTTP_URL = `https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`;
const SAFE_WS_URL = WS_URL.replace(/api-key=[^&]+/, 'api-key=***');

const connection = new Connection(HTTP_URL, 'confirmed');
const tracker = new PoolTracker();

const MIN_DELAY_MS = 1_000;
const MAX_DELAY_MS = 30_000;

// Slot → unix seconds cache to avoid repeated getBlockTime calls per slot
const slotTimeCache = new Map<number, number>();
const SLOT_CACHE_MAX = 1000;

async function getBlockTimeCached(slot: number): Promise<number> {
  const cached = slotTimeCache.get(slot);
  if (cached !== undefined) return cached;

  const t = await connection.getBlockTime(slot);
  const result = t ?? Math.floor(Date.now() / 1000);

  if (slotTimeCache.size >= SLOT_CACHE_MAX) {
    const firstKey = slotTimeCache.keys().next().value;
    if (firstKey !== undefined) slotTimeCache.delete(firstKey);
  }
  slotTimeCache.set(slot, result);
  return result;
}

function computePriceAndVolume(
  tokenAmount: bigint,
  pairedAmount: bigint,
  pairedMint: string,
  decimals: number,
  solPriceUsd: number,
): { priceUsd: string | null; volumeUsd: string | null } {
  if (tokenAmount === 0n) return { priceUsd: null, volumeUsd: null };

  let pairedUsd: number;

  if (pairedMint === WSOL_MINT) {
    pairedUsd = (Number(pairedAmount) / 1e9) * solPriceUsd;
  } else if (pairedMint === USDC_MINT) {
    pairedUsd = Number(pairedAmount) / 1e6;
  } else {
    return { priceUsd: null, volumeUsd: null };
  }

  const tokenDecimalAmount = Number(tokenAmount) / Math.pow(10, decimals);
  const priceUsd = tokenDecimalAmount === 0 ? null : (pairedUsd / tokenDecimalAmount).toFixed(12);
  const volumeUsd = pairedUsd.toFixed(4);

  return { priceUsd, volumeUsd };
}

// ---------------------------------------------------------------------------
// pump.fun TradeEvent handler
// ---------------------------------------------------------------------------

async function handlePumpfunMessage(raw: string): Promise<void> {
  let parsed: unknown;
  try { parsed = JSON.parse(raw) as unknown; } catch { return; }

  if (!isLogsNotification(parsed)) return;
  const { slot } = parsed.params.result.context;
  const { signature, err, logs } = parsed.params.result.value;
  if (err !== null && err !== undefined) return;

  const event = parseTradeEventFromLogs(logs);
  if (!event) return;

  const info = tracker.get(event.mint);
  if (!info) return; // token not tracked

  let solPriceUsd: number;
  try { solPriceUsd = await getSolPriceUsd(); } catch (e) {
    log.error('sol_price_unavailable', { err: String(e) });
    return;
  }

  const blockTimeSecs = await getBlockTimeCached(slot).catch(() => Math.floor(Date.now() / 1000));
  const blockTime = new Date(blockTimeSecs * 1000);

  const tokenAmount = event.tokenAmount;
  const pairedAmount = event.solAmount;
  const { priceUsd, volumeUsd } = computePriceAndVolume(
    tokenAmount, pairedAmount, WSOL_MINT, info.decimals, solPriceUsd,
  );

  const row: SwapRow = {
    chain: 'solana',
    dex: 'pumpfun',
    poolAddress: info.poolAddress,
    tokenAddress: event.mint,
    blockNumber: slot,
    blockTime,
    txHash: signature,
    eventIndex: 0,
    traderAddress: event.user,
    side: event.isBuy ? 'buy' : 'sell',
    tokenAmount,
    pairedAmount,
    priceUsd,
    volumeUsd,
    poolTokenReserveAfter: event.realTokenReserves,
    poolPairedReserveAfter: event.realSolReserves,
    rawEvent: { slot, signature, logs },
  };

  try {
    const outcome = await insertSwap(dbPool, row);
    log.info(`swap_${outcome}`, {
      dex: 'pumpfun', mint: event.mint, side: row.side,
      token_amount: tokenAmount.toString(), sol_amount: pairedAmount.toString(),
      price_usd: priceUsd, signature,
    });
  } catch (insertErr) {
    log.error('swap_insert_failed', { dex: 'pumpfun', signature, err: String(insertErr) });
  }
}

// ---------------------------------------------------------------------------
// CPMM SwapEvent handler
// ---------------------------------------------------------------------------

async function handleCpmmMessage(raw: string): Promise<void> {
  let parsed: unknown;
  try { parsed = JSON.parse(raw) as unknown; } catch { return; }

  if (!isLogsNotification(parsed)) return;
  const { slot } = parsed.params.result.context;
  const { signature, err, logs } = parsed.params.result.value;
  if (err !== null && err !== undefined) return;

  const event = parseCpmmSwapFromLogs(logs);
  if (!event) return;

  // Determine which side is the tracked token
  const inputInfo = tracker.get(event.inputMint);
  const outputInfo = tracker.get(event.outputMint);
  if (!inputInfo && !outputInfo) return; // neither mint is tracked

  // tracked token is the one we're monitoring; paired is the other
  const isInputTracked = inputInfo !== undefined;
  const info = (isInputTracked ? inputInfo : outputInfo) as NonNullable<typeof inputInfo>;
  const pairedMint = isInputTracked ? event.outputMint : event.inputMint;
  const tokenAmount = isInputTracked ? event.inputAmount : event.outputAmount;
  const pairedAmount = isInputTracked ? event.outputAmount : event.inputAmount;
  const side: 'buy' | 'sell' = isInputTracked ? 'sell' : 'buy';

  let solPriceUsd: number;
  try { solPriceUsd = await getSolPriceUsd(); } catch (e) {
    log.error('sol_price_unavailable', { err: String(e) });
    return;
  }

  const blockTimeSecs = await getBlockTimeCached(slot).catch(() => Math.floor(Date.now() / 1000));
  const blockTime = new Date(blockTimeSecs * 1000);

  const { priceUsd, volumeUsd } = computePriceAndVolume(
    tokenAmount, pairedAmount, pairedMint, info.decimals, solPriceUsd,
  );

  const row: SwapRow = {
    chain: 'solana',
    dex: 'raydium',
    poolAddress: event.poolId,
    tokenAddress: info.tokenAddress,
    blockNumber: slot,
    blockTime,
    txHash: signature,
    eventIndex: 0,
    traderAddress: '', // CPMM SwapEvent does not emit trader address; see README
    side,
    tokenAmount,
    pairedAmount,
    priceUsd,
    volumeUsd,
    poolTokenReserveAfter: null,
    poolPairedReserveAfter: null,
    rawEvent: { slot, signature, logs },
  };

  try {
    const outcome = await insertSwap(dbPool, row);
    log.info(`swap_${outcome}`, {
      dex: 'raydium_cpmm', pool: event.poolId, token: info.tokenAddress,
      side, token_amount: tokenAmount.toString(), paired_amount: pairedAmount.toString(),
      price_usd: priceUsd, signature,
    });
  } catch (insertErr) {
    log.error('swap_insert_failed', { dex: 'raydium_cpmm', signature, err: String(insertErr) });
  }
}

// ---------------------------------------------------------------------------
// WebSocket infrastructure
// ---------------------------------------------------------------------------

interface LogsNotification {
  jsonrpc: string;
  method: string;
  params: {
    result: {
      context: { slot: number };
      value: { signature: string; err: unknown; logs: string[] };
    };
    subscription: number;
  };
}

function isLogsNotification(v: unknown): v is LogsNotification {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return r['method'] === 'logsNotification';
}

function subscribeMsg(programId: string): string {
  return JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'logsSubscribe',
    params: [{ mentions: [programId] }, { commitment: 'confirmed' }],
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

async function runSubscription(
  label: string,
  programId: string,
  handler: (raw: string) => Promise<void>,
): Promise<void> {
  let delay = MIN_DELAY_MS;

  while (true) {
    try {
      await new Promise<void>((_, reject) => {
        const ws = new WebSocket(WS_URL);

        ws.once('open', () => {
          delay = MIN_DELAY_MS;
          log.info('ws_connected', { label, url: SAFE_WS_URL });
          ws.send(subscribeMsg(programId));
        });

        ws.on('message', (data: WebSocket.RawData) => {
          void handler(data.toString()).catch((e: unknown) => {
            log.error('message_handler_error', { label, err: String(e) });
          });
        });

        ws.once('close', (code: number) => reject(new Error(`ws closed (${code})`)));
        ws.once('error', (e: Error) => { ws.terminate(); reject(e); });
      });
    } catch (err) {
      log.error('ws_disconnected', { label, err: String(err), retry_ms: delay });
      await sleep(delay);
      delay = Math.min(delay * 2, MAX_DELAY_MS);
    }
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

async function run(): Promise<void> {
  log.info('swap_collector_starting', {
    programs: Object.keys(PROGRAMS),
    note: 'AMM v4 deferred — see BACKLOG.md',
  });

  await tracker.refresh(dbPool);
  tracker.startAutoRefresh(dbPool, 60_000);

  // Run subscriptions concurrently; each manages its own reconnect loop
  await Promise.all([
    runSubscription('pumpfun', PROGRAMS.PUMPFUN, handlePumpfunMessage),
    runSubscription('cpmm', PROGRAMS.RAYDIUM_CPMM, handleCpmmMessage),
  ]);
}

run().catch((err: unknown) => {
  log.error('fatal', { err: String(err) });
  process.exit(1);
});
