import { config } from 'dotenv';
import pg from 'pg';

config();

const url = process.env['DATABASE_URL'];
if (!url) {
  throw new Error('DATABASE_URL is not set in environment / .env');
}

export const pool = new pg.Pool({ connectionString: url });
