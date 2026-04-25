-- migrate:up
CREATE TABLE wallet_actions (

    action_id                   BIGSERIAL,
    chain                       TEXT                NOT NULL,
    wallet_address              TEXT                NOT NULL,
    action_type                 TEXT                NOT NULL,

    related_token               TEXT,
    related_pool                TEXT,

    block_number                BIGINT              NOT NULL,
    block_time                  TIMESTAMPTZ         NOT NULL,
    detected_at                 TIMESTAMPTZ         NOT NULL    DEFAULT now(),
    tx_hash                     TEXT                NOT NULL,

    amount_token                NUMERIC(78,0),
    amount_paired               NUMERIC(78,0),
    amount_usd                  NUMERIC(20,4),

    raw_event                   JSONB               NOT NULL,

    PRIMARY KEY (action_id, block_time),

    CONSTRAINT wallet_actions_chain_check
        CHECK (chain IN ('solana', 'base')),

    CONSTRAINT wallet_actions_type_check
        CHECK (action_type IN (
            'swap',
            'lp_add',
            'lp_remove',
            'authority_call',
            'mint',
            'freeze',
            'transfer'
        ))
);

SELECT create_hypertable('wallet_actions', 'block_time', chunk_time_interval => INTERVAL '1 day');

CREATE INDEX idx_wallet_actions_wallet_time ON wallet_actions (wallet_address, block_time DESC);
CREATE INDEX idx_wallet_actions_token_time  ON wallet_actions (related_token, block_time DESC);

-- migrate:down
DROP TABLE IF EXISTS wallet_actions;
