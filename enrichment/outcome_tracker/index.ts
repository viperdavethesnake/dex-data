import { config } from 'dotenv';
import { Connection } from '@solana/web3.js';
import { log } from '../../lib/logger.js';
import { pool } from '../../lib/pool.js';
import { fetchDue, insertOutcome } from './db.js';
import { fetchSolPriceUsd, buildSnapshot } from './snapshot.js';

config();

const HELIUS_API_KEY = process.env['HELIUS_API_KEY'];
if (!HELIUS_API_KEY) {
  log.error('startup_failed', { reason: 'HELIUS_API_KEY not set' });
  process.exit(1);
}

const HTTP_URL = `https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`;
const connection = new Connection(HTTP_URL, 'confirmed');

const POLL_INTERVAL_MS = 30_000;
const BATCH_SIZE = 50;
const CONCURRENT = 5;

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

async function processBatch(): Promise<void> {
  const due = await fetchDue(pool, BATCH_SIZE);
  if (due.length === 0) return;

  log.info('batch_start', { count: due.length });

  let solPriceUsd: number;
  try {
    solPriceUsd = await fetchSolPriceUsd();
  } catch (err) {
    log.error('sol_price_failed', { err: String(err) });
    return;
  }

  let inserted = 0;
  let errors = 0;

  // Process in chunks of CONCURRENT
  for (let i = 0; i < due.length; i += CONCURRENT) {
    const chunk = due.slice(i, i + CONCURRENT);
    await Promise.all(
      chunk.map(async launch => {
        try {
          const snap = await buildSnapshot(connection, launch, solPriceUsd);
          const outcome = await insertOutcome(pool, {
            launch_id: launch.launch_id,
            t_offset_seconds: launch.t_offset_seconds,
            snapshot_time: launch.snapshot_time,
            ...snap,
          });
          if (outcome === 'inserted') inserted++;
          log.info(`outcome_${outcome}`, {
            launch_id: launch.launch_id,
            t_offset: launch.t_offset_seconds,
            price_usd: snap.price_usd,
            lp_still_present: snap.lp_still_present,
          });
        } catch (err) {
          errors++;
          log.error('outcome_failed', {
            launch_id: launch.launch_id,
            t_offset: launch.t_offset_seconds,
            err: String(err),
          });
        }
      }),
    );
  }

  log.info('batch_done', { inserted, errors, total: due.length });
}

async function run(): Promise<void> {
  log.info('outcome_tracker_starting', { poll_interval_ms: POLL_INTERVAL_MS });

  while (true) {
    try {
      await processBatch();
    } catch (err) {
      log.error('poll_error', { err: String(err) });
    }
    await sleep(POLL_INTERVAL_MS);
  }
}

run().catch((err: unknown) => {
  log.error('fatal', { err: String(err) });
  process.exit(1);
});
