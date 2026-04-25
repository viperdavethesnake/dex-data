-- migrate:up
CREATE EXTENSION IF NOT EXISTS timescaledb;

-- migrate:down
-- Cannot drop timescaledb while hypertables exist.
-- Run down migrations for tables first (handled automatically by dbmate
-- when rolling back in reverse order), then this drop becomes safe.
DROP EXTENSION IF EXISTS timescaledb;
