-- =============================================================================
-- TABLE: wallet_actions
-- Higher-level wallet event log. Records wallet-observable events beyond raw
-- swaps: LP adds/removes, mint/freeze authority calls, and future enrichment
-- signals (honeypot trap activations, cluster flags).
--
-- Swaps are mirrored here as action_type='swap' by the collector so the
-- wallet layer has a single table to query for per-wallet timelines.
-- The raw swap detail remains in the swaps table; this table carries only
-- what's needed for wallet profiling.
--
-- Hypertable on block_time. No FK to launches (same reasoning as swaps).
-- =============================================================================

CREATE TABLE wallet_actions (

    -- -------------------------------------------------------------------------
    -- Identity
    -- -------------------------------------------------------------------------
    action_id                   BIGSERIAL,
    chain                       TEXT                NOT NULL,
    wallet_address              TEXT                NOT NULL,

    -- Extensible action taxonomy. CHECK constraint lists current known types;
    -- update the constraint when new types are added via migration.
    action_type                 TEXT                NOT NULL,

    -- -------------------------------------------------------------------------
    -- Context (nullable: not all action types involve a token or pool)
    -- -------------------------------------------------------------------------
    related_token               TEXT,               -- token_address this action concerns
    related_pool                TEXT,               -- pool_address if applicable

    -- -------------------------------------------------------------------------
    -- Chain position
    -- -------------------------------------------------------------------------
    block_number                BIGINT              NOT NULL,
    block_time                  TIMESTAMPTZ         NOT NULL,
    detected_at                 TIMESTAMPTZ         NOT NULL    DEFAULT now(),
    tx_hash                     TEXT                NOT NULL,

    -- -------------------------------------------------------------------------
    -- Amounts (nullable: authority_call has no token amounts)
    -- -------------------------------------------------------------------------
    amount_token                NUMERIC(78,0),      -- raw token units
    amount_paired               NUMERIC(78,0),      -- raw paired asset units
    amount_usd                  NUMERIC(20,4),      -- USD equivalent (enrichment-filled)

    -- -------------------------------------------------------------------------
    -- Audit
    -- -------------------------------------------------------------------------
    raw_event                   JSONB               NOT NULL,

    -- -------------------------------------------------------------------------
    -- Constraints
    -- -------------------------------------------------------------------------
    PRIMARY KEY (action_id, block_time),

    CONSTRAINT wallet_actions_chain_check
        CHECK (chain IN ('solana', 'base')),

    -- Known action types. New types require a schema migration to add here
    -- so that unknown types fail loudly rather than silently insert garbage.
    CONSTRAINT wallet_actions_type_check
        CHECK (action_type IN (
            'swap',             -- mirrored from swaps table
            'lp_add',           -- liquidity provided
            'lp_remove',        -- liquidity withdrawn
            'authority_call',   -- Solana: mint or freeze authority exercised
            'mint',             -- tokens minted post-launch
            'freeze',           -- token account frozen
            'transfer'          -- raw token transfer (wallet tracking)
        ))

);

-- -------------------------------------------------------------------------
-- Hypertable
-- 1-day chunks (same as swaps; volume expected to be lower).
-- -------------------------------------------------------------------------
SELECT create_hypertable(
    'wallet_actions',
    'block_time',
    chunk_time_interval => INTERVAL '1 day'
);

-- -------------------------------------------------------------------------
-- Indexes
-- -------------------------------------------------------------------------

-- Primary: wallet timeline (sequential scan of one wallet's history)
CREATE INDEX idx_wallet_actions_wallet_time     ON wallet_actions (wallet_address, block_time DESC);

-- Token-centric: all wallets that touched a given token
CREATE INDEX idx_wallet_actions_token_time      ON wallet_actions (related_token, block_time DESC);

COMMENT ON TABLE wallet_actions IS
    'Wallet event log. action_type=swap rows are inserted by the collector '
    'in parallel with swaps inserts; lp_add/lp_remove/authority_call rows '
    'come from dedicated event listeners or enrichment workers. '
    'amount_usd is NULL until the USD enrichment worker runs.';
