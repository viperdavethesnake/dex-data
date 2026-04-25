# Database Migrations

## Migration Tool: dbmate

**Chosen.** dbmate is the migration tool for this project.

Rationale:
- **Language-agnostic** — a single Go binary; no dependency on whichever
  application language is chosen for collectors
- **SQL-native** — migrations are plain `.sql` files, no DSL to learn
- **Simple model** — `up` and `down` halves in one file, a `schema_migrations`
  table for state, nothing else
- **Docker-friendly** — `DATABASE_URL` env var, no config file required
- **No daemon** — runs to completion and exits; easy to wire into scripts

Alternative considered and not chosen: `golang-migrate` (similar, but
dbmate's `--no-dump-schema` and `--wait` flags are more convenient for
this use case). Alembic rejected: couples DB layer to Python before a
language is chosen.

## Installation (do not install yet)

```bash
# macOS
brew install dbmate

# Linux (single binary)
curl -fsSL -o /usr/local/bin/dbmate \
  https://github.com/amacneil/dbmate/releases/latest/download/dbmate-linux-amd64
chmod +x /usr/local/bin/dbmate

# Docker (no install needed)
docker run --rm ghcr.io/amacneil/dbmate --help
```

## Usage

```bash
# Apply all pending migrations
dbmate up

# Roll back the last migration
dbmate down

# Check migration status
dbmate status

# Create a new migration file
dbmate new <migration_name>
```

dbmate reads `DATABASE_URL` from the environment (or `.env` in the project
root). Set it to match `.env.example`:

```
DATABASE_URL=postgresql://dex:changeme@localhost:5433/dex_data
```

## File Naming Convention

```
db/migrations/
  001_extensions.sql
  002_create_launches.sql
  003_create_swaps.sql
  004_create_wallet_actions.sql
  005_create_launch_outcomes.sql
  006_create_indexes.sql          ← indexes separated for clarity
  ...
```

Each file has `-- migrate:up` and `-- migrate:down` sections:

```sql
-- migrate:up
CREATE TABLE example ( ... );

-- migrate:down
DROP TABLE IF EXISTS example;
```

The `create_hypertable()` calls go in the `up` section immediately after
the corresponding `CREATE TABLE`. Down migrations for hypertables must drop
the table (TimescaleDB does not support "unconverting" a hypertable).

## Execution Order

Schema files in `db/schemas/` are the authoritative design reference.
Migrations in `db/migrations/` are the executable artifacts that apply
those designs to a live database. The two must stay in sync.

Apply order:
1. `001_extensions.sql` — `CREATE EXTENSION IF NOT EXISTS timescaledb`
2. `002_create_launches.sql` — launches table + indexes
3. `003_create_swaps.sql` — swaps hypertable + indexes
4. `004_create_wallet_actions.sql` — wallet_actions hypertable + indexes
5. `005_create_launch_outcomes.sql` — launch_outcomes hypertable + indexes + FK

## Open Questions

- **Q1.** TimescaleDB continuous aggregates (future OHLCV views): should they
  live in migrations or be managed separately?
- **Q2.** CI database: should migrations run against a real TimescaleDB
  instance in CI (Docker service) or a plain Postgres (some TS features
  won't be testable)?
- **Q3.** Seed data application: should `dbmate` handle it (via a seed
  migration) or a separate `scripts/seed_db.sh`?
