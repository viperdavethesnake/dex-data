-- migrate:up
CREATE TABLE launches (

    launch_id                   BIGSERIAL           PRIMARY KEY,
    chain                       TEXT                NOT NULL,
    dex                         TEXT                NOT NULL,
    pool_address                TEXT                NOT NULL,
    token_address               TEXT                NOT NULL,
    paired_asset                TEXT                NOT NULL,

    block_number                BIGINT              NOT NULL,
    block_time                  TIMESTAMPTZ         NOT NULL,
    tx_hash                     TEXT,
    detected_at                 TIMESTAMPTZ         NOT NULL    DEFAULT now(),

    name                        TEXT,
    symbol                      TEXT,
    decimals                    SMALLINT,
    total_supply                NUMERIC(78,0),

    initial_liquidity_usd       NUMERIC(20,4),
    initial_token_in_pool       NUMERIC(78,0),
    initial_paired_in_pool      NUMERIC(78,0),

    mint_authority              TEXT,
    freeze_authority            TEXT,
    has_transfer_hook           BOOLEAN,

    buy_tax_bps                 INTEGER,
    sell_tax_bps                INTEGER,

    lp_locked                   BOOLEAN,
    lp_lock_duration_seconds    BIGINT,
    lp_locker_contract          TEXT,
    lp_burned                   BOOLEAN,

    deployer_address            TEXT,
    deployer_age_days           INTEGER,
    deployer_prior_tokens       INTEGER,

    top10_holder_pct            NUMERIC(5,2),
    deployer_hold_pct           NUMERIC(5,2),

    raw_event                   JSONB               NOT NULL,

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

CREATE INDEX idx_launches_chain_dex_time   ON launches (chain, dex, block_time DESC);
CREATE INDEX idx_launches_token_address    ON launches (token_address);
CREATE INDEX idx_launches_deployer_address ON launches (deployer_address);
CREATE INDEX idx_launches_pool_address     ON launches (pool_address);
CREATE INDEX idx_launches_block_time       ON launches (block_time DESC);

-- migrate:down
DROP TABLE IF EXISTS launches;
