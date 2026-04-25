-- =============================================================================
-- TABLE: launch_outcomes
-- Periodic state snapshots for each launch at fixed time offsets after
-- the launch block_time. This is the label source table for ML training.
--
-- Populated by a scheduled checkpoint job, not by the real-time collector.
-- Rows are immutable once written (a given launch_id + t_offset_seconds
-- should have exactly one row). The job uses ON CONFLICT DO NOTHING.
--
-- snapshot_time is deterministic: launch.block_time + t_offset_seconds.
-- computed_at records when our job actually ran (always >= snapshot_time).
--
-- FK to launches is safe here: launches is not a hypertable, so standard
-- Postgres FK enforcement applies.
-- =============================================================================

CREATE TABLE launch_outcomes (

    -- -------------------------------------------------------------------------
    -- Identity
    -- -------------------------------------------------------------------------
    outcome_id                  BIGSERIAL,
    launch_id                   BIGINT              NOT NULL    REFERENCES launches(launch_id),

    -- Offset from launch block_time in seconds. Known values: 300 (5min),
    -- 3600 (1h). Additional horizons added via migration as needed.
    t_offset_seconds            INTEGER             NOT NULL,

    -- Target time of this snapshot (= launch.block_time + t_offset_seconds).
    -- Used as the hypertable partition key.
    snapshot_time               TIMESTAMPTZ         NOT NULL,

    -- When our checkpoint job actually computed and wrote this row.
    computed_at                 TIMESTAMPTZ         NOT NULL    DEFAULT now(),

    -- -------------------------------------------------------------------------
    -- Price and liquidity at snapshot_time
    -- -------------------------------------------------------------------------
    price_usd                   NUMERIC(30,12),                 -- last trade price at or before snapshot_time
    liquidity_usd               NUMERIC(20,4),                  -- pool TVL at snapshot_time

    -- -------------------------------------------------------------------------
    -- Cumulative activity in the window [launch.block_time, snapshot_time)
    -- -------------------------------------------------------------------------
    cumulative_buys             INTEGER,
    cumulative_sells            INTEGER,
    cumulative_volume_usd       NUMERIC(20,4),
    unique_buyer_count          INTEGER,

    -- -------------------------------------------------------------------------
    -- Holder state at snapshot_time (from enrichment; may be NULL if
    -- the holder snapshot job hasn't run for this token yet)
    -- -------------------------------------------------------------------------
    top10_holder_pct            NUMERIC(5,2),

    -- -------------------------------------------------------------------------
    -- Rug / exit signals
    -- -------------------------------------------------------------------------
    lp_still_present            BOOLEAN,
    -- Composite rug flag: TRUE if any of:
    --   lp_still_present = FALSE (LP fully pulled)
    --   launch.sell_tax_bps > 5000 (sell tax > 50%, detected post-launch)
    --   a mint authority call was observed in wallet_actions within the window
    is_rugged                   BOOLEAN,

    -- -------------------------------------------------------------------------
    -- Audit
    -- -------------------------------------------------------------------------
    raw_snapshot                JSONB,              -- point-in-time aggregation inputs for replayability

    -- -------------------------------------------------------------------------
    -- Constraints
    -- -------------------------------------------------------------------------
    PRIMARY KEY (outcome_id, snapshot_time),

    -- Enforce one row per (launch, horizon). snapshot_time is included because
    -- TimescaleDB requires the partition key in all unique constraints.
    -- Since snapshot_time = launch.block_time + t_offset_seconds it is
    -- functionally determined by (launch_id, t_offset_seconds).
    CONSTRAINT launch_outcomes_dedup
        UNIQUE (launch_id, t_offset_seconds, snapshot_time),

    CONSTRAINT launch_outcomes_offset_positive
        CHECK (t_offset_seconds > 0),

    CONSTRAINT launch_outcomes_holder_pct_range
        CHECK (top10_holder_pct BETWEEN 0 AND 100)

);

-- -------------------------------------------------------------------------
-- Hypertable
-- 7-day chunks: launch_outcomes volume is orders of magnitude lower than
-- swaps. Revisit if horizons multiply significantly.
-- -------------------------------------------------------------------------
SELECT create_hypertable(
    'launch_outcomes',
    'snapshot_time',
    chunk_time_interval => INTERVAL '7 days'
);

-- -------------------------------------------------------------------------
-- Indexes
-- -------------------------------------------------------------------------

-- Primary ML query: fetch all horizons for a given launch
CREATE INDEX idx_launch_outcomes_launch_offset  ON launch_outcomes (launch_id, t_offset_seconds);

-- Time-range scans (e.g., all 5-min snapshots in a training window)
CREATE INDEX idx_launch_outcomes_snapshot_time  ON launch_outcomes (snapshot_time DESC);

COMMENT ON TABLE launch_outcomes IS
    'Immutable checkpoint snapshots per (launch, horizon). Written by a scheduled '
    'job, not the real-time collector. is_rugged is a derived composite flag; '
    'raw_snapshot stores the inputs used so the flag can be recomputed if '
    'the rug heuristic changes.';

COMMENT ON COLUMN launch_outcomes.snapshot_time IS
    'Deterministic: = launch.block_time + t_offset_seconds. '
    'Used as hypertable partition key. computed_at records when the job ran.';

COMMENT ON COLUMN launch_outcomes.is_rugged IS
    'TRUE if: lp_still_present=FALSE OR sell_tax_bps > 5000 at snapshot time '
    'OR a mint authority call was observed within the window. '
    'Threshold values subject to revision; raw_snapshot enables recompute.';
