-- migrate:up
CREATE TABLE swaps (

    swap_id                     BIGSERIAL,
    chain                       TEXT                NOT NULL,
    dex                         TEXT                NOT NULL,
    pool_address                TEXT                NOT NULL,
    token_address               TEXT                NOT NULL,

    block_number                BIGINT              NOT NULL,
    block_time                  TIMESTAMPTZ         NOT NULL,
    detected_at                 TIMESTAMPTZ         NOT NULL    DEFAULT now(),
    tx_hash                     TEXT                NOT NULL,
    event_index                 INTEGER             NOT NULL,

    trader_address              TEXT                NOT NULL,
    side                        TEXT                NOT NULL,
    token_amount                NUMERIC(78,0)       NOT NULL,
    paired_amount               NUMERIC(78,0)       NOT NULL,

    price_usd                   NUMERIC(30,12),
    volume_usd                  NUMERIC(20,4),

    pool_token_reserve_after    NUMERIC(78,0),
    pool_paired_reserve_after   NUMERIC(78,0),

    raw_event                   JSONB               NOT NULL,

    PRIMARY KEY (swap_id, block_time),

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

SELECT create_hypertable('swaps', 'block_time', chunk_time_interval => INTERVAL '1 day');

CREATE INDEX idx_swaps_pool_time        ON swaps (pool_address, block_time DESC);
CREATE INDEX idx_swaps_trader_time      ON swaps (trader_address, block_time DESC);
CREATE INDEX idx_swaps_token_time       ON swaps (token_address, block_time DESC);

-- migrate:down
DROP TABLE IF EXISTS swaps;
