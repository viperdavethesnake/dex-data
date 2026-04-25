-- =============================================================================
-- TABLE: swaps
-- One row per individual trade on a tracked pool. This is the highest-volume
-- table and is the primary TimescaleDB hypertable, partitioned by block_time
-- with 1-day chunks.
--
-- PRIMARY KEY is composite (swap_id, block_time) because TimescaleDB requires
-- the partition column in every unique constraint.
--
-- No FK to launches: enforcing referential integrity across a hypertable at
-- this write rate has unacceptable overhead. Integrity is maintained by the
-- collector (it only inserts swaps for pools present in launches).
-- =============================================================================

CREATE TABLE swaps (

    -- -------------------------------------------------------------------------
    -- Identity
    -- -------------------------------------------------------------------------
    swap_id                     BIGSERIAL,
    chain                       TEXT                NOT NULL,
    dex                         TEXT                NOT NULL,
    pool_address                TEXT                NOT NULL,
    token_address               TEXT                NOT NULL,

    -- -------------------------------------------------------------------------
    -- Chain position
    -- -------------------------------------------------------------------------
    block_number                BIGINT              NOT NULL,
    block_time                  TIMESTAMPTZ         NOT NULL,
    detected_at                 TIMESTAMPTZ         NOT NULL    DEFAULT now(),
    tx_hash                     TEXT                NOT NULL,

    -- Unified event position column: log_index for EVM, instruction_index for Solana.
    -- Scoped to (chain, tx_hash, event_index) for deduplication.
    event_index                 INTEGER             NOT NULL,

    -- -------------------------------------------------------------------------
    -- Trade
    -- -------------------------------------------------------------------------
    trader_address              TEXT                NOT NULL,
    side                        TEXT                NOT NULL,   -- 'buy' | 'sell' relative to token_address
    token_amount                NUMERIC(78,0)       NOT NULL,   -- raw on-chain units (uint256)
    paired_amount               NUMERIC(78,0)       NOT NULL,   -- raw on-chain units of paired asset

    -- USD-normalized values (NULL until price enrichment runs)
    price_usd                   NUMERIC(30,12),                 -- price per token in USD at trade time
    volume_usd                  NUMERIC(20,4),                  -- token_amount converted to USD

    -- -------------------------------------------------------------------------
    -- Pool reserves after this swap (nullable: not all DEXes emit reserves)
    -- Uniswap V3/V4 do not emit raw reserves; Raydium/Orca/pump.fun do.
    -- -------------------------------------------------------------------------
    pool_token_reserve_after    NUMERIC(78,0),
    pool_paired_reserve_after   NUMERIC(78,0),

    -- -------------------------------------------------------------------------
    -- Audit
    -- -------------------------------------------------------------------------
    raw_event                   JSONB               NOT NULL,

    -- -------------------------------------------------------------------------
    -- Constraints
    -- -------------------------------------------------------------------------
    PRIMARY KEY (swap_id, block_time),

    -- Deduplication key: collector uses ON CONFLICT DO NOTHING on this
    CONSTRAINT swaps_dedup
        UNIQUE (chain, tx_hash, event_index, block_time),

    CONSTRAINT swaps_chain_check
        CHECK (chain IN ('solana', 'base')),

    CONSTRAINT swaps_dex_check
        CHECK (dex IN ('pumpfun', 'raydium', 'orca', 'meteora',
                        'aerodrome', 'uniswap_v3', 'uniswap_v4')),

    CONSTRAINT swaps_side_check
        CHECK (side IN ('buy', 'sell')),

    CONSTRAINT swaps_amounts_nonneg
        CHECK (token_amount >= 0 AND paired_amount >= 0)

);

-- -------------------------------------------------------------------------
-- Hypertable (run after CREATE TABLE)
-- 1-day chunks sized for expected swap volume per day across all tracked pools.
-- Revisit chunk interval once real ingest volume is measured.
-- -------------------------------------------------------------------------
SELECT create_hypertable(
    'swaps',
    'block_time',
    chunk_time_interval => INTERVAL '1 day'
);

-- -------------------------------------------------------------------------
-- Indexes (created after hypertable conversion)
-- TimescaleDB automatically creates per-chunk indexes matching these.
-- -------------------------------------------------------------------------

-- Pool-level OHLCV aggregation (most common ML feature query)
CREATE INDEX idx_swaps_pool_time        ON swaps (pool_address, block_time DESC);

-- Wallet activity lookups (deployer behavior, wash trading detection)
CREATE INDEX idx_swaps_trader_time      ON swaps (trader_address, block_time DESC);

-- Token-level aggregation across all pools for the same token
CREATE INDEX idx_swaps_token_time       ON swaps (token_address, block_time DESC);

COMMENT ON TABLE swaps IS
    'One row per trade on a tracked pool. High-volume hypertable; 1-day chunks. '
    'No FK to launches by design (write-rate overhead). price_usd and volume_usd '
    'start NULL and are filled by the USD price enrichment worker.';

COMMENT ON COLUMN swaps.event_index IS
    'EVM: log_index within the transaction. Solana: instruction_index. '
    'Combined with (chain, tx_hash) for deduplication.';

COMMENT ON COLUMN swaps.side IS
    'Direction relative to token_address. buy = trader received token_address, '
    'sell = trader gave token_address. Derived from token in/out at ingest.';
