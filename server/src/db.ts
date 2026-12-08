import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { isProd } from './config.js';

export interface Db {
  query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

export function pgOptions(url: string): pg.PoolConfig {
  const u = new URL(url);
  const local = ['localhost', '127.0.0.1'].includes(u.hostname);
  // sslmode in the URL would override the ssl option below.
  u.searchParams.delete('sslmode');
  const ca = process.env.DATABASE_CA_CERT;
  return {
    connectionString: u.toString(),
    ssl: local ? false : ca ? { ca } : { rejectUnauthorized: false },
  };
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const pool = new pg.Pool({ ...pgOptions(url), max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
    pool.on('error', (e) => console.error('db pool error:', e.message));
    return {
      query: async (sql, params) => (await pool.query(sql, params as unknown[])).rows,
      close: () => pool.end(),
    };
  }
  if (isProd()) throw new Error('DATABASE_URL is required in production');
  const { PGlite } = await import('@electric-sql/pglite');
  const lite = new PGlite();
  for (const file of ['001_init.sql', '002_seed.sql']) {
    await lite.exec(await readFile(new URL(`../db/${file}`, import.meta.url), 'utf8'));
  }
  return {
    query: async <T>(sql: string, params?: unknown[]) => (await lite.query<T>(sql, params as any[])).rows,
    close: () => lite.close(),
  };
}

let instance: Promise<Db> | null = null;
export function getDb(): Promise<Db> {
  instance ??= connect().catch((e) => {
    instance = null;
    throw e;
  });
  return instance;
}
export async function closeDb(): Promise<void> {
  const current = instance;
  instance = null;
  if (current) await (await current).close();
}
