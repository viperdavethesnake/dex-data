import { config } from 'dotenv';
import pg from 'pg';

config();

const { Pool } = pg;

const url = process.env['DATABASE_URL'];
if (!url) {
  console.error('ERROR: DATABASE_URL not set in environment / .env');
  process.exit(1);
}

const pool = new Pool({ connectionString: url });

async function run(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('SELECT 1');
    console.log('✓ Postgres connection OK');

    const { rows } = await client.query<{ schemaname: string; tablename: string }>(`
      SELECT schemaname, tablename
      FROM pg_tables
      WHERE schemaname = 'public'
      ORDER BY tablename
    `);

    console.log(`\nTables in public schema (${rows.length}):`);
    for (const row of rows) {
      console.log(`  ${row.schemaname}.${row.tablename}`);
    }

    const { rows: ht } = await client.query<{ hypertable_name: string; num_chunks: number }>(`
      SELECT hypertable_name, num_chunks
      FROM timescaledb_information.hypertables
      ORDER BY hypertable_name
    `);

    console.log(`\nTimescaleDB hypertables (${ht.length}):`);
    for (const row of ht) {
      console.log(`  ${row.hypertable_name}  (chunks: ${row.num_chunks})`);
    }

    console.log('\n✓ Healthcheck passed');
  } finally {
    client.release();
    await pool.end();
  }
}

run().catch((err: unknown) => {
  console.error('✗ Healthcheck failed:', err);
  process.exit(1);
});
