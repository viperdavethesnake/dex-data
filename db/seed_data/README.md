# Seed Data

## Purpose

Known-good test fixtures for development and CI. Seed data lets developers
spin up a fresh database and immediately have realistic rows to query against
without waiting for the live collector to run.

**No fixtures exist yet.** Seed data will be written after the schema is
confirmed stable (i.e., after the first real ingestion run validates the
column types and constraints against live events).

## Planned Fixtures

| File                          | Contents                                           |
|-------------------------------|----------------------------------------------------|
| `launches_sample.sql`         | ~50 real launches (scrubbed if needed), one per DEX |
| `swaps_sample.sql`            | ~500 swaps across the sample launches              |
| `wallet_actions_sample.sql`   | wallet_actions rows derived from the sample swaps  |
| `launch_outcomes_sample.sql`  | pre-computed T+5min and T+1h checkpoints           |

## Conventions

- Seed files are plain `INSERT` statements, not `COPY` (portable across tools)
- All timestamps are absolute UTC, not relative to `now()`
- Seed files must be idempotent: use `ON CONFLICT DO NOTHING`
- Real wallet addresses and token addresses may appear (on-chain data is public),
  but no private keys or API credentials ever appear here

## Open Questions

- **Q1.** Should seed data come from mainnet (real events, realistic distributions)
  or be entirely synthetic (no real addresses, no regulatory questions)?
- **Q2.** Should seed data be stored in git or fetched by a setup script?
  Realistic swap volumes can produce large SQL files.
- **Q3.** Is a dedicated test schema (separate Postgres schema, not database)
  the right isolation mechanism for CI, or a separate DB?
