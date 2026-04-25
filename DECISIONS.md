# Locked Decisions

Decisions recorded here are finalized. Do not reopen without a recorded reason.

---

## Chains

**Locked:** Base, Solana

Rationale: highest combined meme/new-token activity volume at time of scoping.

---

## DEXes in Scope

**Locked:**

| DEX          | Chain   |
|--------------|---------|
| pump.fun     | Solana  |
| Raydium      | Solana  |
| Orca         | Solana  |
| Meteora      | Solana  |
| Aerodrome    | Base    |
| Uniswap V3   | Base    |
| Uniswap V4   | Base    |

---

## Storage

**Locked:** Postgres 16 + TimescaleDB

- TimescaleDB for time-series hypertables (swap events at volume)
- Standard Postgres tables for launches and wallet aggregates
- No alternative stores (no ClickHouse, no DuckDB) until data scale justifies revisiting

---

## Observation Units

**Locked:** three event types will be modeled from day one

1. **Token launches** — pool/mint creation
2. **Swap events** — individual trades
3. **Wallet actions** — derived per-address activity

---

## Prediction Horizons Under Consideration

**Under consideration (not locked):** 5 minutes, 1 hour

- 30-second horizon explicitly deferred (see BACKLOG.md)
- Final selection depends on ML target definition, which is not yet decided

---

## Schema Design

**Locked.** Four tables defined in `db/schemas/`:

| Table              | Type        | Partition key   | Chunk interval |
|--------------------|-------------|-----------------|----------------|
| `launches`         | standard    | —               | —              |
| `swaps`            | hypertable  | `block_time`    | 1 day          |
| `wallet_actions`   | hypertable  | `block_time`    | 1 day          |
| `launch_outcomes`  | hypertable  | `snapshot_time` | 7 days         |

Key column-level decisions locked:
- Token/pool addresses: `TEXT` (not `bytea`) — handles both base58 and 0x-hex
- Raw on-chain amounts: `NUMERIC(78,0)` — fits uint256
- USD amounts: `NUMERIC(20,4)`
- Prices: `NUMERIC(30,12)`
- All tables carry `block_time` (chain) and `detected_at` (collector wall clock)
- All tables carry `raw_event JSONB` for replayability
- `swaps.event_index` is a single column serving `log_index` (Base) and
  `instruction_index` (Solana)
- No FK from `swaps` or `wallet_actions` to `launches` (write-rate constraint)
- `launch_outcomes` → `launches` FK is safe (launches is not a hypertable)

---

## Migration Tool

**Locked:** dbmate v2.32.0

Rationale: language-agnostic Go binary, plain SQL files, Docker-friendly,
no daemon. See `db/migrations/README.md` for usage and file conventions.

Binary installed at `~/.local/bin/dbmate`. Run via `scripts/migrate.sh`.

---

## Collector Language

**Locked:** TypeScript (Node 20+, currently running Node 24)

Rationale:
- `@solana/web3.js` v2 + `@coral-xyz/anchor` are the de-facto standard for
  Solana — no other language's ecosystem comes close in maturity or breadth
- `viem` on Base/EVM is TypeScript-first and the current industry best practice
- `pg` (node-postgres) is battle-tested for Postgres
- Node 24 already installed; no additional runtime to manage
- Speed of development over runtime performance is the right tradeoff at
  5min/1h horizons
- Python remains a natural choice for the ML layer independently; the split
  (TS for collectors, Python for ML) is intentional

Project initialized: pnpm 10.33.2, TypeScript 6, strict mode, ESM (`"type": "module"`).
Minimum dependencies installed: `pg`, `dotenv`, `tsx`.
Entry point for future collector code: `src/`.

---

## Database Status

**Live.** Postgres 16 + TimescaleDB running via Docker Compose on port 5433.

Migrations applied (dbmate, 2026-04-25):
| Migration | Table |
|-----------|-------|
| 20260424000001 | timescaledb extension |
| 20260424000002 | launches |
| 20260424000003 | swaps (hypertable) |
| 20260424000004 | wallet_actions (hypertable) |
| 20260424000005 | launch_outcomes (hypertable, FK → launches) |

Container name: `dex-data-db`. Volume: `dex-data_db-data` (persistent).

---

## pump.fun Collector

**Locked.** First working collector shipped end-to-end.

- Transport: Helius WebSocket `logsSubscribe` with `mentions` filter on pump.fun program ID
- Parser: manual Borsh decode of `CreateEvent` Anchor event (discriminator = `sha256("event:CreateEvent")[0..8]`)
- Enrichment fields: all NULL at insert time; async enrichment pass is a future task
- Reconnect: exponential backoff 1 s → 30 s on WebSocket close
- Tests: vitest unit tests for parser in `tests/collectors/solana/pumpfun/parser.test.ts`
- Entry point: `collectors/solana/pumpfun/index.ts`
- Runner: `./scripts/run_collector.sh solana pumpfun`

Requires `HELIUS_API_KEY` in `.env` (sign up at helius.dev).

---

## Base RPC Provider

**Locked: Alchemy**

- WebSocket: `wss://base-mainnet.g.alchemy.com/v2/<ALCHEMY_BASE_API_KEY>`
- HTTP: `https://base-mainnet.g.alchemy.com/v2/<ALCHEMY_BASE_API_KEY>`
- Subscription method: `eth_subscribe` with `logs` filter, one WebSocket connection per factory contract
- Requires `ALCHEMY_BASE_API_KEY` in `.env`

---

## Base Contract Addresses (verified 2026-04-25)

| DEX | Contract | Address |
|-----|----------|---------|
| Aerodrome v1 | PoolFactory | `0x420DD381b31aEf6683db6B902084cB0FFECe40Da` |
| Aerodrome Slipstream | CLFactory | `0x5e7BB104d84c7CB9B682AaC2F3d509f5F406809A` |
| Uniswap V3 | UniswapV3Factory | `0x33128a8fC17869897dcE68Ed026d694621f6FDfD` |
| Uniswap V4 | PoolManager | `0x498581ff718922c3f8e6a244956af099b2652b2b` |

All verified on basescan.org against known deployer addresses. keccak256 topic0 hashes in `collectors/base/README.md`.

---

## Solana Swap Collector

**Locked.** Shipped for pump.fun + Raydium CPMM.

| DEX | Program ID | Status |
|-----|-----------|--------|
| pump.fun | `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P` | **Live** |
| Raydium CPMM | `CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C` | **Live** |
| Raydium AMM v4 | `675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8` | **Deferred** — see BACKLOG |
| Raydium CLMM | `CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK` | Not started |
| Orca Whirlpool | `whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc` | Not started |
| Meteora DLMM | `LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo` | Deferred — event format uncertain |

Why CPMM over AMM v4 first: pump.fun tokens graduate to CPMM. AMM v4 is native Rust (no Anchor events) and requires one `getTransaction` RPC call per notification to extract pool address — cost-prohibitive at AMM v4 volume on Helius free tier.

Filtering approach: by `token_address` (not pool_address) because TradeEvent and CPMM SwapEvent both carry token mints, not pool addresses.

Runner: `./scripts/run_collector.sh solana swaps`

---

## Outcome Tracker

**Locked.** First enrichment worker shipped.

- Entry point: `enrichment/outcome_tracker/index.ts`
- Runner: `./scripts/run_collector.sh enrichment outcomes`
- Checkpoints: T+60s, T+300s, T+3600s, T+86400s
- Price source: bonding curve virtual reserves + CoinGecko SOL/USD (free, no key)
- LP check: bonding curve account present AND `complete = false`
- `is_rugged`: `!lp_still_present` — known false positive for graduated (Raydium-migrated) tokens
- Idempotent: ON CONFLICT DO NOTHING on `(launch_id, t_offset_seconds, snapshot_time)`
- Poll interval: 30 seconds, batch size 50, concurrency 5
- Validation script: `scripts/validate_outcomes.sh`
- Cumulative swap stats (buys/sells/volume) left NULL until swap collector is running

---

## Open Questions

| Topic                          | Status                                          |
|--------------------------------|-------------------------------------------------|
| Prediction targets             | Not defined — highest priority for ML phase     |
| Success / eval metrics         | Not defined — depends on target                 |
| Data retention policy          | Not defined — set after real ingest rates known |
| RPC providers (Solana)         | **Locked — Helius** (WebSocket + HTTP)          |
| RPC providers (Base)           | **Locked — Alchemy** (WebSocket + HTTP)         |
| Enrichment architecture        | Pending — push vs. pull, queue vs. poll         |
| Feature engineering            | Not started — blocked on target definition      |
| Model family / ML framework    | Not chosen — Python likely; framework TBD       |
| Experiment tracking tool       | Not chosen                                      |
| Hypertable chunk tuning        | Pending — tune after measuring real volume      |
| TimescaleDB continuous aggs    | Not defined — define after query patterns known |
