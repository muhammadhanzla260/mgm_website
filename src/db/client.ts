import { Pool as NeonPool, neonConfig } from '@neondatabase/serverless';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-serverless';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import ws from 'ws';
import * as schema from './schema';

/**
 * Neon in production (over WebSocket on port 443: Namecheap shared hosting blocks 5432),
 * plain node-postgres for the local embedded database.
 */
function create() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  if (url.includes('neon.tech')) {
    neonConfig.webSocketConstructor = ws;
    const pool = new NeonPool({ connectionString: url, max: 5 });
    return drizzleNeon(pool, { schema });
  }
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  return drizzlePg(pool, { schema });
}

type Db = ReturnType<typeof create>;

const g = globalThis as unknown as { __mgmDb?: Db };

/** One pool per process (survives dev-server reloads). */
export function db(): Db {
  if (!g.__mgmDb) g.__mgmDb = create();
  return g.__mgmDb;
}

export { schema };
