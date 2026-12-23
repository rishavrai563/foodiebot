import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const { Pool } = pg;

export function createDatabase(connectionString?: string) {
  const url =
    connectionString ??
    process.env.DATABASE_URL ??
    'postgresql://twiggy:twiggy@localhost:5432/twiggy_genie';
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool, { schema });
  return { db, pool };
}

let cached: ReturnType<typeof createDatabase> | null = null;

export function getDatabase() {
  if (!cached) {
    cached = createDatabase();
  }
  return cached;
}

export type Database = ReturnType<typeof createDatabase>['db'];
export { schema };
