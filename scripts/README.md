# Scripts

## Status

**Placeholder only.** No scripts exist yet. Scripts will be written once
the language for the project is chosen and the collector/enrichment layer
is being built.

## Scripts Planned

| Script             | Purpose                                                       |
|--------------------|---------------------------------------------------------------|
| `start_db.sh`      | Run `docker compose up -d db` and wait for healthcheck        |
| `stop_db.sh`       | Run `docker compose down` (data volume preserved)             |
| `run_collector.sh` | Start a collector for a given chain + DEX (args: chain, dex) |
| `run_enricher.sh`  | Start a named enrichment worker                               |
| `dump_data.sh`     | Export tables to CSV/Parquet for ML training use              |
| `run_migrations.sh`| Apply pending DB migrations (wraps chosen migration tool)     |
| `check_ingest.sh`  | Quick sanity check: how many rows ingested in the last N min? |

## Conventions (draft)

- Scripts are plain shell (bash) wrappers — they invoke the actual application
  code, they are not the application code
- Each script reads from `.env` (via `source .env` or a dotenv loader) and
  fails fast if required variables are not set
- Scripts should be idempotent where possible (safe to run twice)

## Open Questions

- **Q1.** Should `dump_data.sh` export to CSV, Parquet, or both? (Depends
  on what ML training framework is chosen.)
- **Q2.** `run_collector.sh` — does it start a long-running process, or
  submit a job to a queue? Depends on collector architecture.
- **Q3.** Process supervision: systemd units, supervisor, Docker, or a
  process manager like PM2? Not decided.
- **Q4.** Should scripts live here or in a `Makefile` at the project root?
