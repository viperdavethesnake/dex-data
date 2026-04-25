# Enrichment

## What Is Enrichment?

Enrichment is post-ingest processing. After a raw event lands in the database
(launch, swap, or wallet action), enrichment workers perform additional lookups
and computations that are too slow, too expensive, or too dependent on external
APIs to do inline during collection.

Enrichment does **not** modify raw event rows. It writes to separate columns,
separate tables, or joins that the ML feature layer consumes.

## Enrichers Planned

Each enricher will be a separate, independently runnable worker.

### 1. Deployer History Enricher
- **Trigger:** new row in `launches`
- **Work:** look up the deployer address's full on-chain history
  - How many tokens has this wallet deployed before?
  - What happened to those tokens? (rugged, still active, migrated?)
  - How old is the wallet?
  - Has it been funded by a known wallet cluster?
- **Output:** a deployer profile row or columns on `launches`

### 2. Holder Concentration Enricher
- **Trigger:** new row in `launches`, then periodically at T+5min, T+1h
- **Work:** fetch the current token holder distribution
  - Top-N holders by balance
  - % held by top 10, top 50 wallets
  - Dev/deployer wallet still holding?
- **Output:** snapshot rows in a `holder_snapshots` table (not yet designed)
- **Data source:** on-chain token accounts (Solana) or ERC-20 Transfer history (Base)

### 3. LP Lock Status Enricher
- **Trigger:** new row in `launches`
- **Work:** check whether initial liquidity is locked
  - Known lock contracts: Unicrypt, Team.Finance, Mudra (Solana)
  - Is LP locked? For how long?
- **Output:** lock status columns on `launches` or a separate `lp_locks` table

### 4. Honeypot / Rug Indicator Enricher
- **Trigger:** new row in `launches`
- **Work:** simulate a buy and sell to detect trading restrictions
  - Can wallets sell freely?
  - Are there hidden transfer taxes?
  - Is the contract verified / source visible?
- **Data source:** simulation (e.g. Tenderly for EVM), static analysis of
  bytecode, or third-party APIs (GoPlus, Rugcheck)
- **Output:** risk flag columns on `launches`

### 5. USD Price Normalization Enricher
- **Trigger:** new rows in `swaps`
- **Work:** attach USD prices to swap rows that lack them
  - Source SOL/USD and ETH/USD prices from a price feed
  - Compute `price_usd` and `volume_usd` for each swap
- **Data source:** Pyth (Solana), Chainlink (Base), or a centralized feed
- **Output:** update `price_usd` and `volume_usd` columns on `swaps`

### 6. Social Metadata Enricher (deferred — see BACKLOG)
- Twitter/X account linked to token
- Telegram group activity
- Not in scope for this phase

## Architecture Notes

- Each enricher consumes from the raw tables and writes to enriched columns
  or side tables — never modifies raw event data
- Workers should be idempotent: safe to re-run on already-enriched rows
- Enrichment lag (time from ingest to enriched) needs to be tracked;
  some ML features are time-sensitive (T+5min label depends on enrichment
  completing before T+5min)
- Enrichment ordering matters: LP lock check should happen before the
  T+5min outcome checkpoint is written

## Open Questions

- **Q1.** Push vs pull: should enrichers subscribe to a queue/event stream
  from the collector, or poll the database for un-enriched rows?
- **Q2.** Failure handling: if an external API call fails (GoPlus is down),
  does the row stay un-enriched forever? Need a retry and dead-letter strategy.
- **Q3.** USD price normalization: do it inline in enrichment, or use
  TimescaleDB continuous aggregates + a price reference table?
- **Q4.** Holder concentration on Solana requires fetching all token accounts
  — expensive at scale. How frequently and for how many tokens do we do this?
- **Q5.** GoPlus and Rugcheck: third-party APIs with rate limits and
  potential downtime. Are they acceptable dependencies for a real-time pipeline?
- **Q6.** Should enrichment results be versioned? If GoPlus updates its
  scoring model, do we re-enrich historical rows?
