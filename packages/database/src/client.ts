import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool, type PoolClient } from 'pg';
import { PGlite } from '@electric-sql/pglite';

const __dbDir = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dbDir, '../../..');

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
}

export interface DatabaseClient extends DbExecutor {
  mode: 'postgres' | 'pglite';
  withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function createPgPoolClient(connectionString: string): DatabaseClient {
  const isSupabaseOrCloud =
    connectionString.includes('supabase') ||
    connectionString.includes('render.com') ||
    connectionString.includes('neon.tech') ||
    connectionString.includes('sslmode=require');

  const pool = new Pool({
    connectionString,
    ssl: isSupabaseOrCloud ? { rejectUnauthorized: false } : undefined,
    max: 15,
  });

  const wrap = (client: Pool | PoolClient): DbExecutor => ({
    async query<T = Record<string, unknown>>(sql: string, params?: unknown[]) {
      const res = await client.query(sql, params);
      return {
        rows: res.rows as T[],
        rowCount: res.rowCount ?? res.rows.length,
      };
    },
    async exec(sql: string) {
      await client.query(sql);
    },
  });

  const base = wrap(pool);

  return {
    mode: 'postgres',
    ...base,
    async withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(wrap(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

function createPgliteClient(dataDir?: string): DatabaseClient {
  if (dataDir && dataDir !== 'memory://') {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const pg = dataDir === 'memory://' ? new PGlite() : new PGlite(dataDir);

  const wrap = (target: Pick<PGlite, 'query' | 'exec'>): DbExecutor => ({
    async query<T = Record<string, unknown>>(sql: string, params?: unknown[]) {
      const res = await target.query<T>(sql, params);
      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      };
    },
    async exec(sql: string) {
      await target.exec(sql);
    },
  });

  const base = wrap(pg);

  return {
    mode: 'pglite',
    ...base,
    async withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
      return pg.transaction(async (tx) => fn(wrap(tx)));
    },
    async close() {
      await pg.close();
    },
  };
}

let singletonDb: DatabaseClient | null = null;

export function createDatabase(databaseUrl?: string): DatabaseClient {
  const url = (databaseUrl ?? process.env.DATABASE_URL ?? '').trim();

  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) {
    return createPgPoolClient(url);
  }

  if (url === 'memory://') {
    return createPgliteClient('memory://');
  }

  const localDir = url.startsWith('pglite://')
    ? url.replace('pglite://', '')
    : path.resolve(REPO_ROOT, '.pglite/twiggy');

  return createPgliteClient(localDir);
}

export function getDatabase(): DatabaseClient {
  if (!singletonDb) {
    singletonDb = createDatabase();
  }
  return singletonDb;
}

export async function closeDatabase(): Promise<void> {
  if (singletonDb) {
    await singletonDb.close();
    singletonDb = null;
  }
}
