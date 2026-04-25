# Backlog — Explicitly Out of Scope Right Now

Items here are acknowledged and intentionally deferred. Each entry records why it was deferred so the decision can be revisited with context.

---

## Trading Execution

**Deferred indefinitely at this phase.**
This project collects data only. No order routing, no wallet signing, no position management.

---

## Strategy Logic

**Deferred — no targets defined yet.**
No entry/exit logic, no signal generation, no backtesting framework. Strategy depends on ML targets that have not been defined.

---

## Model Training

**Deferred — scaffolding only.**
The `ml/` directory exists to hold future work. No actual models, training runs, or eval pipelines will be built until data collection is stable and prediction targets are chosen.

---

## 30-Second Prediction Horizon

**Deferred — requires colocated infrastructure.**
Sub-minute prediction at Solana's transaction throughput requires colocation near RPC nodes. That infrastructure is not available at this stage. Revisit when deployment topology is decided.

---

## Data Retention Policy

**Deferred — depends on volume observed in practice.**
Retention periods, hot/cold tiering, and archival strategy will be set once real ingestion rates are measured.

---

## Production Deployment / Cloud Hosting

**Deferred.**
All infrastructure runs locally for now. Cloud hosting, managed Postgres, Kubernetes, etc. are not in scope until the collection layer is stable.

---

## Additional Chains or DEXes

**Deferred.**
No new chains (e.g., Ethereum mainnet, Arbitrum, Sui) and no additional DEXes until the seven in scope are collecting cleanly.

---

## Social / Off-Chain Metadata Enrichment

**Deferred.**
Enriching token launches with Twitter/X account, Telegram group membership,
or Discord activity is potentially valuable but introduces fragile external
API dependencies (scraping, OAuth) and is not needed for the core data
collection phase.

---

## Wallet Graph Analysis

**Deferred.**
Clustering deployer wallets by funding source or behavioral similarity
requires graph computation across the full `wallet_actions` table. Useful
for catching serial ruggers, but not implementable until the base data is
flowing and the feature engineering phase begins.

---

## Online / Real-Time Inference Serving

**Deferred.**
Batch scoring (write predictions to DB after training) is sufficient for v1.
A real-time inference API would require a feature store and low-latency
serving infrastructure. Revisit if a real-time use case is defined.

---

## ERC-20 Transfer Event Indexing (Base)

**Deferred.**
Indexing all ERC-20 Transfer events on Base would enable detailed wallet
tracking but generates extremely high event volume. Deferred until swap
and launch collection is stable and the marginal value of Transfer events
is assessed.

---

## Realized PnL Tracking

**Deferred.**
Computing realized PnL per wallet requires lot matching (FIFO/LIFO/average
cost basis) across all swaps for a given wallet. Complex to implement
correctly, especially across chains. Deferred until the label definition
phase clarifies whether PnL is needed as a feature or target.

---

## Process Supervision / Production Operations

**Deferred.**
Systemd unit files, supervisor configs, alerting, and on-call runbooks are
not in scope until the collection layer is proven stable in a local
environment.

---

## TimescaleDB Continuous Aggregates (OHLCV)

**Deferred — define after query patterns are confirmed.**
Continuous aggregates for 1-min, 5-min, and 1-hour OHLCV candles will be
the primary ML feature source, but their definitions (bucket sizes,
refresh policies, compression policies) depend on actual query patterns
observed during exploratory analysis. Placeholder listed in `db/schemas/99_views.sql`.

---

## Chunk Interval Tuning

**Deferred — set after real ingest volume is measured.**
Swaps and wallet_actions use 1-day chunks; launch_outcomes uses 7-day chunks.
These are reasonable starting points but should be tuned once we know
actual rows-per-day on each chain. TimescaleDB recommends chunk size that
fits ~25% of available RAM.

---

## Data Retention / Compression Policy

**Deferred — depends on volume observed in practice.**
TimescaleDB compression and `add_retention_policy()` will be configured
once real ingest rates and storage costs are known. At minimum, swaps
older than the training window are candidates for compression.

---

## Materialized Views and Deployer Stats

**Deferred — define after schema is live and queried.**
`deployer_stats` (per-deployer rug rate, avg peak multiplier) and
`token_leaderboard` (top tokens by rolling volume) were identified during
schema design. Both require the base tables to be populated before the
right refresh cadence and index strategy can be chosen.

---

## Schema-Level Test Fixtures

**Deferred — waiting for schema stability.**
`db/seed_data/` placeholder exists. Real fixtures will be written after
the first live ingestion confirms column types are correct against real
events.

---

## Raydium AMM v4 Swap Collector

**Deferred — architectural constraint.**

AMM v4 (`675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8`) is a native Rust program with no Anchor events. Swap detection via `logsSubscribe` only delivers the signature and `ray_log: <base64>` binary blobs. The `ray_log` format contains swap amounts but NOT the pool address — that requires fetching the full transaction via `getTransaction(signature)`.

At AMM v4 volume, one `getTransaction` call per notification would exhaust Helius free-tier credits, mostly for pools we don't track. Pool-address pre-filtering is impossible without the transaction fetch.

**Correct architecture**: Helius Geyser gRPC (`subscribeTransactions` with `accountInclude` filter on known pool addresses). This delivers only transactions touching tracked pools without a separate RPC call per event.

Revisit when Helius Geyser access is available or when a second RPC tier is provisioned.

---

## Raydium CLMM Swap Collector

**Not started.**

CLMM (`CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK`) is Anchor-based and log-parseable. Deferred because no tracked tokens currently use CLMM pools. Add when non-pump.fun Solana launches are collected.

---

## Orca Whirlpool Swap Collector

**Deferred — pending non-pump.fun launch tracking.**

Orca Whirlpool (`whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc`) is Anchor-based. Swap event is `Swap` with standard fields. Deferred until Phase 7 (per ROADMAP.md) when non-pump.fun Solana DEX launches are collected.

---

## Meteora DLMM Swap Collector

**Deferred — event format uncertain.**

Meteora DLMM (`LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo`) event format has not been verified against an authoritative IDL source. Do not implement until the exact Borsh layout is confirmed from the Meteora SDK or deployed program IDL.

---

## CPMM trader_address

**Deferred.** The CPMM `SwapEvent` does not include the trader's wallet address. Filling `trader_address` for CPMM swaps requires either:
1. Fetching the transaction and extracting the signer (same `getTransaction` cost as AMM v4), or
2. Helius Geyser gRPC which delivers account keys alongside logs.

Until resolved, `trader_address = ''` is stored for CPMM swaps.

---

## Cumulative Swap Stats in launch_outcomes

**Deferred — blocked on swap collector stability.**

`launch_outcomes.cumulative_buys`, `cumulative_sells`, `cumulative_volume_usd`, and `unique_buyer_count` are currently NULL. Populate via a backfill query once swap data is flowing reliably:

```sql
SELECT
  launch_id,
  COUNT(*) FILTER (WHERE side = 'buy')  AS cumulative_buys,
  COUNT(*) FILTER (WHERE side = 'sell') AS cumulative_sells,
  SUM(volume_usd)                        AS cumulative_volume_usd,
  COUNT(DISTINCT trader_address)         AS unique_buyer_count
FROM swaps
WHERE token_address = $1
  AND block_time <= $2  -- snapshot_time
GROUP BY launch_id;
```

Note: `unique_buyer_count` will undercount while CPMM `trader_address` is empty.

---

## Uniswap V4 Hook Interpretation

**Deferred — capture only.**

V4 hooks are arbitrary smart contracts attached to pools. Their behavior can include:
dynamic fees, access control, oracle injection, MEV protection, or custom AMM curves.

**Current approach:** capture the hook address in `launches.raw_event`. Do not call
into hook contracts or attempt to infer hook behavior.

**Future work:**
1. Classify hooks by known types (e.g., using a hook registry or bytecode fingerprinting).
2. Flag hooked pools in the ML feature set as a categorical variable.
3. Consider filtering hooked pools out of training data for a first clean baseline model.

Revisit when V4 volume is measurable and hook diversity is understood.

---

## Base Buy/Sell Tax Detection

**Deferred — enrichment concern.**

Honeypot.is and GoPlus APIs provide token tax/honeypot data. Not collected at ingest time.

On-chain alternative: simulate a buy and sell in a single call (via a static multicall)
to compute effective tax bps. Requires a custom simulation contract or use of
Tenderly/Alchemy simulation API. Cost: one RPC call per token launch.

Implement as an enrichment pass (similar to outcome tracker) after base launch collection
is stable. Store results in `launches.buy_tax_bps` and `launches.sell_tax_bps`.

---

## Aerodrome Slipstream Parser

**Deferred — Phase 7 follow-up.**

Factory: `0x5e7BB104d84c7CB9B682AaC2F3d509f5F406809A`. Parser expected to be nearly
identical to Uniswap V3 (same event ABIs). Verify before reusing V3 code by calling
`eth_getLogs` on a known Slipstream pool.

Ship after Aerodrome v1 + Uniswap V3 are validated with 30 minutes of live data.

---

## Uniswap V4 Parser

**Deferred — Phase 7 follow-up.**

PoolManager: `0x498581ff718922c3f8e6a244956af099b2652b2b`. Amounts are `int128`
(not `int256` like V3). Requires poolId → token pair map populated from Initialize events.
Hook address must be captured and stored. Ship after v1 + V3 validated.
