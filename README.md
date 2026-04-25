# DEX Data Collection System

## Purpose

Collect structured event data from decentralized exchanges (DEXes) on Base and Solana for downstream ML model training. This project is **data collection scaffolding only** — no trading, no execution, no ML models yet.

## Current Scope

- Ingest token launch events, swap events, and wallet actions from DEXes in scope
- Store raw and enriched event data in Postgres + TimescaleDB
- Provide a clean, queryable data foundation for future ML feature engineering

This phase ends when data is flowing reliably into the database. Strategy, model targets, and production deployment are out of scope.

## Chains in Scope

| Chain   | Notes                        |
|---------|------------------------------|
| Solana  | High-frequency meme activity |
| Base    | EVM-compatible L2            |

## DEXes in Scope

| DEX          | Chain   |
|--------------|---------|
| pump.fun     | Solana  |
| Raydium      | Solana  |
| Orca         | Solana  |
| Meteora      | Solana  |
| Aerodrome    | Base    |
| Uniswap V3   | Base    |
| Uniswap V4   | Base    |

## Observation Units

- **Token launches** — new pool/token creation events
- **Swap events** — individual trade records with price, volume, direction
- **Wallet actions** — per-address activity derived from the above

## Storage

- **Postgres 16** with **TimescaleDB** extension
- Time-series hypertables for swap events; standard tables for launches and wallet aggregates

## Repository Layout

```
dex-data/
├── config/          # Runtime configuration files (no secrets)
├── db/
│   ├── migrations/  # Ordered schema migrations
│   └── schemas/     # Schema definitions and ERDs
├── collectors/
│   ├── solana/      # Solana chain collectors
│   └── base/        # Base chain collectors
├── enrichment/      # Post-ingest enrichment jobs
├── ml/
│   ├── features/    # Feature engineering
│   ├── labels/      # Label generation
│   └── training/    # Model training scaffolding
├── notebooks/       # Exploratory analysis
├── scripts/         # Ops and utility scripts
└── tests/           # Test suite
```

## What Is Not Here Yet

See `BACKLOG.md` for explicitly deferred scope.
See `DECISIONS.md` for locked architectural decisions.
