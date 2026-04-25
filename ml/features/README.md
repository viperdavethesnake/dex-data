# ML — Feature Engineering

## Purpose

Transform raw and enriched data from the database into feature vectors
suitable for model training and inference. Feature engineering reads from
the `launches`, `swaps`, `wallet_actions`, and enrichment tables, then
writes to dedicated feature tables (not yet designed).

**No targets are defined yet. No features are final.** This README records
the categories of features under consideration only.

## Feature Categories

### Price & Volume Features (from `swaps`)
Computed over the window [T0, T0+horizon):
- OHLCV at multiple granularities (1min candles, 5min candles)
- Price velocity: rate of change over sub-windows
- Buy/sell ratio (volume-weighted)
- Trade count and unique wallet count
- Volume acceleration: is buying accelerating or decelerating?
- Largest single trade size vs. average trade size

### Launch Context Features (from `launches`)
- Initial liquidity amount (USD)
- Initial price
- DEX where launched
- Time of day / day of week (UTC)
- Token metadata present? (name, symbol, image, description)
- Contract verified?

### Deployer Features (from `wallet_actions` + deployer enrichment)
- Number of prior token launches by this deployer
- Outcome distribution of prior launches (% rugged, % still active)
- Deployer wallet age (days since first on-chain activity)
- Deployer wallet funding source (CEX withdrawal, mixer, fresh wallet)

### Holder Concentration Features (from holder snapshots)
- % supply held by top 10 wallets at T0
- % supply held by deployer wallet at T0
- Gini coefficient of holder distribution (if computable efficiently)
- Number of distinct holders at T0

### LP / Risk Features (from enrichment)
- LP locked: yes/no
- LP lock duration (days)
- Honeypot flag
- Transfer tax detected
- GoPlus / Rugcheck risk score (if used)

### Wallet Graph Features (deferred — see BACKLOG)
- Cluster membership: is this deployer connected to known rug wallets?
- Funding wallet reuse across multiple launches

## Feature Table Design (not yet started)

Feature tables will be separate from raw event tables. Design decisions
pending:
- One wide feature table per (token, horizon) or normalized feature store?
- Point-in-time correct feature computation to prevent leakage?
- Online feature store (for future real-time inference) vs. batch-only?

## Open Questions

- **Q1.** What is the prediction target? Feature selection is meaningless
  without a defined target. This is the highest-priority open question for
  the ML layer.
- **Q2.** Point-in-time correctness: features must only use data available
  at T0 (for launch-time features) or at T0+horizon (for window features).
  How do we enforce this and prevent leakage?
- **Q3.** Feature store: batch-only (write to Postgres, read at training time)
  or do we need online serving later (for real-time inference)?
- **Q4.** How do we handle tokens with very few swaps in the window?
  Impute, drop, or special-case sparse tokens?
- **Q5.** Should raw swap data be featurized at collector time (streaming
  feature computation) or always from the database (batch)?
- **Q6.** Wallet graph features require graph computation across the entire
  wallet_actions table. Is this in scope for v1?
