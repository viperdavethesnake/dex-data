-- migrate:up
CREATE TABLE launch_outcomes (

    outcome_id                  BIGSERIAL,
    launch_id                   BIGINT              NOT NULL    REFERENCES launches(launch_id),
    t_offset_seconds            INTEGER             NOT NULL,
    snapshot_time               TIMESTAMPTZ         NOT NULL,
    computed_at                 TIMESTAMPTZ         NOT NULL    DEFAULT now(),

    price_usd                   NUMERIC(30,12),
    liquidity_usd               NUMERIC(20,4),

    cumulative_buys             INTEGER,
    cumulative_sells            INTEGER,
    cumulative_volume_usd       NUMERIC(20,4),
    unique_buyer_count          INTEGER,

    top10_holder_pct            NUMERIC(5,2),

    lp_still_present            BOOLEAN,
    is_rugged                   BOOLEAN,

    raw_snapshot                JSONB,

    PRIMARY KEY (outcome_id, snapshot_time),

    CONSTRAINT launch_outcomes_dedup
        UNIQUE (launch_id, t_offset_seconds, snapshot_time),

    CONSTRAINT launch_outcomes_offset_positive
        CHECK (t_offset_seconds > 0),

    CONSTRAINT launch_outcomes_holder_pct_range
        CHECK (top10_holder_pct BETWEEN 0 AND 100)
);

SELECT create_hypertable('launch_outcomes', 'snapshot_time', chunk_time_interval => INTERVAL '7 days');

CREATE INDEX idx_launch_outcomes_launch_offset ON launch_outcomes (launch_id, t_offset_seconds);
CREATE INDEX idx_launch_outcomes_snapshot_time ON launch_outcomes (snapshot_time DESC);

-- migrate:down
DROP TABLE IF EXISTS launch_outcomes;
