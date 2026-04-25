# Collector Roadmap

Planned prompts after outcome tracker (Prompt 6). Each prompt is a self-contained session goal.

---

## Prompt 7 — Solana Swap Collector

**Goal:** Collect individual swap events from pump.fun, Raydium, Orca, and Meteora into `swaps`.

### Scope

| DEX | Program ID | Event / Account |
|-----|-----------|-----------------|
| pump.fun | `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P` | `TradeEvent` (Anchor log) |
| Raydium AMM v4 | `675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8` | `SwapBaseIn` / `SwapBaseOut` (log decode) |
| Orca Whirlpool | `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc` | `Swap` (Anchor log) |
| Meteora DLMM | `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo` | `Swap` (Anchor log) |

### Pool filtering

Only collect swaps for pools already in `launches`. The collector should:
1. On start, load the set of known `pool_address` values for `chain = 'solana'` from the DB.
2. Subscribe to `logsSubscribe` with `mentions` filter on each program ID.
3. On each log notification, check if the pool involved is in the known set — skip if not.
4. Refresh the known set every 60 seconds (new launches land continuously).

### Price computation

- **pump.fun**: `price = virtualSolReserves / virtualTokenReserves` (same bonding curve as outcome tracker)
- **Raydium / Orca / Meteora**: derive from swap amounts — `price = sol_amount / token_amount` adjusted for decimals

### Column mapping

| Column | Source |
|--------|--------|
| `chain` | `'solana'` |
| `dex` | e.g. `'raydium'`, `'orca'`, `'meteora'`, `'pumpfun'` |
| `pool_address` | from event or instruction accounts |
| `tx_hash` | transaction signature |
| `block_time` | `getBlockTime(slot)` |
| `event_index` | `instruction_index` |
| `side` | `'buy'` / `'sell'` (relative to token) |
| `token_amount` | raw units (NUMERIC(78,0)) |
| `paired_amount` | SOL lamports (NUMERIC(78,0)) |
| `price_usd` | computed at ingest time |
| `wallet_address` | signer / user from instruction |
| `raw_event` | `{ slot, signature, logs }` |

### Reconnect / resilience

Same exponential backoff pattern as pump.fun collector (1s → 30s). Single WebSocket subscription per program, not per pool.

### Runner

```bash
./scripts/run_collector.sh solana swaps
```

---

## Prompt 8 — Base Launches + Swaps

**Goal:** Collect token launches and swaps from Aerodrome (Slipstream + v1), Uniswap V3, and Uniswap V4 on Base. Lock Base RPC provider.

### RPC provider decision (to make at start of session)

Front-runners: Alchemy, QuickNode. Criteria: WebSocket log subscriptions, event filters by contract address, free tier availability, latency. Expected lock: **Alchemy** (websocket `eth_subscribe logs` with address filter).

### Launch detection

| DEX | Factory | Event |
|-----|---------|-------|
| Aerodrome Slipstream | `0x5e7BB104d84c7CB9B682AaC2F3d509f5F406809A` | `PoolCreated(address,address,int24,address)` |
| Aerodrome v1 | `0x420DD381b31aEf6683db6B902084cB0FFECe40Da` | `PairCreated(address,address,address,uint256)` |
| Uniswap V3 | `0x33128a8fC17869897dcE68Ed026d694621f6FDfD` | `PoolCreated(address,address,uint24,int160,address)` |
| Uniswap V4 | PoolManager (`0x498581fF718922c3f8e6A244956aF099B2652b2b`) | `Initialize(bytes32,address,address,uint24,int24,address)` |

Only ETH-paired or USDC-paired pools are in scope for launches (filter by `token1 == WETH || token1 == USDC`).

### Swap detection

`eth_subscribe` → `logs` filter on the factory/pool address. Decode `Swap` event ABI for each DEX.

### Column mapping

Same `swaps` schema. `event_index` = `logIndex`. `paired_asset` = `'ETH'` or `'USDC'`.

### Runner

```bash
./scripts/run_collector.sh base launches
./scripts/run_collector.sh base swaps
```

---

## Prompt 9 — Wallet Actions + Observability

**Goal:** Derive per-wallet activity rows into `wallet_actions`, and add operational tooling.

### Wallet actions derivation

`wallet_actions` is populated from `swaps`:

```sql
INSERT INTO wallet_actions (chain, wallet_address, token_address, action_type,
  tx_hash, block_time, detected_at, amount, price_usd, raw_event)
SELECT
  chain, wallet_address, -- need token_address on swaps or join launches
  CASE WHEN side = 'buy' THEN 'buy' ELSE 'sell' END,
  tx_hash, block_time, detected_at, token_amount, price_usd,
  raw_event
FROM swaps
WHERE NOT EXISTS (
  SELECT 1 FROM wallet_actions wa WHERE wa.tx_hash = s.tx_hash
);
```

Options:
1. **Inline**: derive and insert into `wallet_actions` synchronously inside the swap collector.
2. **Async worker**: a separate poller that reads new `swaps` rows and fans out to `wallet_actions`.

Recommendation: async worker (same pattern as outcome tracker). Avoids coupling swap write rate to wallet derivation latency.

### Observability scripts

| Script | Purpose |
|--------|---------|
| `scripts/stats.sh` | Counts: launches/hr, swaps/hr, wallet_actions/hr, outcomes behind |
| `scripts/watch.sh` | `watch -n5 ./scripts/stats.sh` wrapper |
| `scripts/health.sh` | DB connectivity, collector process pids, last event timestamps |

### Runner

```bash
./scripts/run_collector.sh enrichment wallet-actions
```

---

## Prompt 10 — First Look at the Data

**Goal:** Explore what's in the database after ≥1 hour of collection. No new features.

### Deliverables

1. `notebooks/01_first_look.ipynb` — Python notebook with:
   - Launch rate over time (launches per 10-minute bucket)
   - Token price trajectories at T+60s, T+300s, T+3600s
   - Distribution of `top10_holder_pct` at T+60s
   - `is_rugged` rate by t_offset
   - Swap volume per token in first 5 minutes
2. `SUMMARY.md` — written observations: what looks interesting, anomalies, any data quality issues found
3. Open questions for ML target definition (feeds into "Prediction targets" in DECISIONS.md open questions table)

### Prerequisites

- At least 100 `launches` rows
- `launch_outcomes` populated for at least the T+60s checkpoint
- Python environment with: `pandas`, `psycopg2-binary`, `matplotlib`, `jupyter`
