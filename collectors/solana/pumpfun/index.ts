import { config } from 'dotenv';
import WebSocket from 'ws';
import { Connection, PublicKey } from '@solana/web3.js';
import { getMint } from '@solana/spl-token';
import { log } from '../../../lib/logger.js';
import { pool } from '../../../lib/pool.js';
import { PUMPFUN_PROGRAM_ID, parseCreateEventFromLogs } from './parser.js';
import { insertLaunch } from './db.js';

config();

const HELIUS_API_KEY = process.env['HELIUS_API_KEY'];
if (!HELIUS_API_KEY) {
  log.error('startup_failed', { reason: 'HELIUS_API_KEY not set' });
  process.exit(1);
}

const WS_URL = `wss://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`;
const HTTP_URL = `https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`;

const MIN_DELAY_MS = 1_000;
const MAX_DELAY_MS = 30_000;

const connection = new Connection(HTTP_URL, 'confirmed');

const SUBSCRIBE_MSG = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'logsSubscribe',
  params: [
    { mentions: [PUMPFUN_PROGRAM_ID] },
    { commitment: 'confirmed' },
  ],
});

interface LogsNotification {
  jsonrpc: string;
  method: string;
  params: {
    result: {
      context: { slot: number };
      value: {
        signature: string;
        err: unknown;
        logs: string[];
      };
    };
    subscription: number;
  };
}

function isLogsNotification(v: unknown): v is LogsNotification {
  if (typeof v !== 'object' || v === null) return false;
  const rec = v as Record<string, unknown>;
  return rec['method'] === 'logsNotification';
}

async function handleMessage(raw: string): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return;
  }

  if (!isLogsNotification(parsed)) return;

  const { slot } = parsed.params.result.context;
  const { signature, err, logs } = parsed.params.result.value;

  if (err !== null && err !== undefined) return;

  const event = parseCreateEventFromLogs(logs);
  if (!event) return;

  log.info('create_event_found', {
    signature,
    mint: event.mint,
    name: event.name,
    symbol: event.symbol,
    bondingCurve: event.bondingCurve,
    slot,
  });

  let mintInfo: Awaited<ReturnType<typeof getMint>>;
  let blockTime: number | null;

  try {
    [mintInfo, blockTime] = await Promise.all([
      getMint(connection, new PublicKey(event.mint)),
      connection.getBlockTime(slot),
    ]);
  } catch (fetchErr: unknown) {
    log.error('fetch_failed', { signature, mint: event.mint, err: String(fetchErr) });
    return;
  }

  try {
    const outcome = await insertLaunch(pool, {
      event,
      txHash: signature,
      slot,
      blockTime: blockTime ?? Math.floor(Date.now() / 1000),
      totalSupply: mintInfo.supply,
      decimals: mintInfo.decimals,
      mintAuthority: mintInfo.mintAuthority !== null ? mintInfo.mintAuthority.toBase58() : null,
      freezeAuthority: mintInfo.freezeAuthority !== null ? mintInfo.freezeAuthority.toBase58() : null,
      rawEvent: { slot, signature, logs },
    });

    log.info(`launch_${outcome}`, {
      signature,
      mint: event.mint,
      name: event.name,
      symbol: event.symbol,
      bondingCurve: event.bondingCurve,
      deployer: event.user,
      supply: mintInfo.supply.toString(),
      decimals: mintInfo.decimals,
    });
  } catch (insertErr: unknown) {
    log.error('insert_failed', { signature, err: String(insertErr) });
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function safeWsUrl(): string {
  return WS_URL.replace(/api-key=[^&]+/, 'api-key=***');
}

async function runOnce(onConnected: () => void): Promise<void> {
  return new Promise<void>((_, reject) => {
    const ws = new WebSocket(WS_URL);

    ws.once('open', () => {
      onConnected();
      log.info('ws_connected', { url: safeWsUrl() });
      ws.send(SUBSCRIBE_MSG);
    });

    ws.on('message', (data: WebSocket.RawData) => {
      void handleMessage(data.toString()).catch((msgErr: unknown) => {
        log.error('message_handler_error', { err: String(msgErr) });
      });
    });

    ws.once('close', (code: number) => {
      reject(new Error(`ws closed with code ${code}`));
    });

    ws.once('error', (wsErr: Error) => {
      ws.terminate();
      reject(wsErr);
    });
  });
}

async function run(): Promise<void> {
  log.info('collector_starting', { program: PUMPFUN_PROGRAM_ID });

  let delay = MIN_DELAY_MS;

  while (true) {
    try {
      await runOnce(() => {
        delay = MIN_DELAY_MS;
      });
    } catch (err: unknown) {
      log.error('ws_disconnected', { err: String(err), retry_ms: delay });
      await sleep(delay);
      delay = Math.min(delay * 2, MAX_DELAY_MS);
    }
  }
}

run().catch((err: unknown) => {
  log.error('fatal', { err: String(err) });
  process.exit(1);
});
