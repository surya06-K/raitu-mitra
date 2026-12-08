// Applies db/*.sql (in name order) to DATABASE_URL.
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { pgOptions } from '../src/db.js';

try { process.loadEnvFile(); } catch { /* no .env file */ }
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

const dir = new URL('../db/', import.meta.url);
const client = new pg.Client(pgOptions(url));
await client.connect();
try {
  for (const file of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    await client.query(await readFile(new URL(file, dir), 'utf8'));
    console.log(`applied ${file}`);
  }
} finally {
  await client.end();
}
