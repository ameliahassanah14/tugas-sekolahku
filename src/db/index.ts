import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function getConnectionString(): string | undefined {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL_NON_POOLING
  );
}

export function isDatabaseConfigured(): boolean {
  if (getConnectionString()) return true;
  return Boolean(process.env.SQL_HOST && process.env.SQL_USER && process.env.SQL_DB_NAME);
}

function resolveSslConfig(connectionString?: string): false | { rejectUnauthorized: boolean } | undefined {
  if (process.env.SQL_SSL === 'false') return false;
  if (process.env.SQL_SSL === 'true') return { rejectUnauthorized: false };
  if (connectionString) {
    if (connectionString.includes('sslmode=disable')) return false;
    if (
      connectionString.includes('sslmode=require') ||
      connectionString.includes('ssl=true') ||
      (!connectionString.includes('localhost') && !connectionString.includes('127.0.0.1'))
    ) {
      return { rejectUnauthorized: false };
    }
  }
  const host = process.env.SQL_HOST || '';
  if (host && !host.startsWith('/') && host !== 'localhost' && host !== '127.0.0.1' && process.env.VERCEL === '1') {
    return { rejectUnauthorized: false };
  }
  return undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const connectionString = getConnectionString();
    const isServerless = process.env.VERCEL === '1';
    const ssl = resolveSslConfig(connectionString);

    global._postgresPool = connectionString
      ? new Pool({
          connectionString,
          ssl,
          max: isServerless ? 5 : 10,
          idleTimeoutMillis: isServerless ? 10000 : 30000,
          connectionTimeoutMillis: 15000,
        })
      : new Pool({
          host: process.env.SQL_HOST,
          port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          ssl,
          max: isServerless ? 5 : 10,
          idleTimeoutMillis: isServerless ? 10000 : 30000,
          connectionTimeoutMillis: 15000,
        });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
