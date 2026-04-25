-- =============================================================================
-- TABLE: launches
-- One row per token / pool creation event. Immutable after insert.
-- Async-enriched columns (deployer_age_days, deployer_prior_tokens,
-- top10_holder_pct, deployer_hold_pct) start NULL and are filled by the
-- enrichment layer after the row lands.
-- =============================================================================

CREATE TABLE launches (

    -- -------------------------------------------------------------------------
    -- Identity
    -- -------------------------------------------------------------------------
    launch_id                   BIGSERIAL           PRIMARY KEY,
    chain                       TEXT                NOT NULL,
    dex                         TEXT                NOT NULL,
    pool_address                TEXT                NOT NULL,
    token_address               TEXT                NOT NULL,
    paired_asset                TEXT                NOT NULL,   -- token address or sentinel ('SOL', 'ETH')

    -- -------------------------------------------------------------------------
    -- Chain position
    -- -------------------------------------------------------------------------
    block_number                BIGINT              NOT NULL,
    block_time                  TIMESTAMPTZ         NOT NULL,
    tx_hash                     TEXT,                           -- creation tx (added for traceability; not in original spec)
    detected_at                 TIMESTAMPTZ         NOT NULL    DEFAULT now(),

    -- -------------------------------------------------------------------------
    -- Token metadata (may arrive async for tokens without on-chain metadata)
    -- -------------------------------------------------------------------------
    name                        TEXT,
    symbol                      TEXT,
    decimals                    SMALLINT,
    total_supply                NUMERIC(78,0),

    -- -------------------------------------------------------------------------
    -- Pool state at T+0
    -- -------------------------------------------------------------------------
    initial_liquidity_usd       NUMERIC(20,4),
    initial_token_in_pool       NUMERIC(78,0),
    initial_paired_in_pool      NUMERIC(78,0),

    -- -------------------------------------------------------------------------
    -- Safety / risk — Solana-specific (NULL on Base rows)
    -- -------------------------------------------------------------------------
    mint_authority              TEXT,               -- pubkey that can mint more; NULL = none (good)
    freeze_authority            TEXT,               -- pubkey that can freeze; NULL = none (good)
    has_transfer_hook           BOOLEAN,            -- Token-2022 transfer hook present

    -- -------------------------------------------------------------------------
    -- Safety / risk — Base-specific (NULL on Solana rows)
    -- -------------------------------------------------------------------------
    buy_tax_bps                 INTEGER,            -- buy tax in basis points (0–10000)
    sell_tax_bps                INTEGER,            -- sell tax in basis points

    -- -------------------------------------------------------------------------
    -- LP lock (cross-chain)
    -- -------------------------------------------------------------------------
    lp_locked                   BOOLEAN,
    lp_lock_duration_seconds    BIGINT,
    lp_locker_contract          TEXT,
    lp_burned                   BOOLEAN,

    -- -------------------------------------------------------------------------
    -- Deployer (async-enriched; NULL until enrichment worker runs)
    -- -------------------------------------------------------------------------
    deployer_address            TEXT,
    deployer_age_days           INTEGER,            -- wallet age at launch time
    deployer_prior_tokens       INTEGER,            -- tokens deployed by this wallet before this one

    -- -------------------------------------------------------------------------
    -- Holder concentration at launch (async-enriched)
    -- -------------------------------------------------------------------------
    top10_holder_pct            NUMERIC(5,2),       -- % supply held by top 10 wallets
    deployer_hold_pct           NUMERIC(5,2),       -- % supply still held by deployer

    -- -------------------------------------------------------------------------
    -- Audit
    -- -------------------------------------------------------------------------
    raw_event                   JSONB               NOT NULL,

    -- -------------------------------------------------------------------------
    -- Constraints
    -- -------------------------------------------------------------------------
    CONSTRAINT launches_chain_pool_uniq
        UNIQUE (chain, pool_address),

    CONSTRAINT launches_chain_check
        CHECK (chain IN ('solana', 'base')),

    CONSTRAINT launches_dex_check
        CHECK (dex IN ('pumpfun', 'raydium', 'orca', 'meteora',
                        'aerodrome', 'uniswap_v3', 'uniswap_v4')),

    CONSTRAINT launches_decimals_range
        CHECK (decimals BETWEEN 0 AND 18),

    CONSTRAINT launches_tax_range
        CHECK (buy_tax_bps BETWEEN 0 AND 10000 AND sell_tax_bps BETWEEN 0 AND 10000),

    CONSTRAINT launches_holder_pct_range
        CHECK (top10_holder_pct BETWEEN 0 AND 100
           AND deployer_hold_pct BETWEEN 0 AND 100)

);

-- -------------------------------------------------------------------------
-- Indexes
-- -------------------------------------------------------------------------

-- Primary query pattern: scan a chain+DEX within a time window
CREATE INDEX idx_launches_chain_dex_time   ON launches (chain, dex, block_time DESC);

-- Token address lookups (join from swaps, enrichment)
CREATE INDEX idx_launches_token_address    ON launches (token_address);

-- Deployer history enrichment
CREATE INDEX idx_launches_deployer_address ON launches (deployer_address);

-- Pool address lookups (join from swaps)
CREATE INDEX idx_launches_pool_address     ON launches (pool_address);

-- Time-range scans without chain/dex filter
CREATE INDEX idx_launches_block_time       ON launches (block_time DESC);

COMMENT ON TABLE launches IS
    'One row per token/pool creation event. Immutable after insert. '
    'Async-enriched columns (deployer_*, top10_holder_pct, deployer_hold_pct, '
    'lp_*) start NULL and are backfilled by the enrichment layer.';
