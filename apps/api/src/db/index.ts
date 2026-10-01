import { existsSync } from 'node:fs';
import path from 'node:path';

import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import * as schema from './schema';

export type Database = NodePgDatabase<typeof schema>;
/** A transaction, or the database itself. */
export type Executor = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

export function connectDatabase(url: string): { db: Database; close: () => Promise<void> } {
  const pool = new Pool({ connectionString: url });
  return { db: drizzle({ client: pool, schema }), close: () => pool.end() };
}

/** The PostgreSQL error behind a failed query; Drizzle wraps it in `cause`. */
export function postgresError(error: unknown): { code: string; constraint?: string } | null {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    const { code, constraint } = cause as { code?: unknown; constraint?: unknown };
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) {
      return typeof constraint === 'string' ? { code, constraint } : { code };
    }
  }
  return null;
}

export const isUniqueViolation = (error: unknown, constraint: string) => {
  const cause = postgresError(error);
  return cause?.code === '23505' && cause.constraint === constraint;
};

// Searched for rather than fixed: this code runs from src/ in development and
// from a bundle in dist/ in production.
export function migrationsFolder(from = import.meta.dirname): string {
  for (let directory = from; ; directory = path.dirname(directory)) {
    const candidate = path.join(directory, 'drizzle');
    if (existsSync(path.join(candidate, 'meta', '_journal.json'))) {
      return candidate;
    }
    if (path.dirname(directory) === directory) {
      throw new Error(`No drizzle migrations folder above ${from}`);
    }
  }
}

export async function runMigrations(db: Database): Promise<void> {
  await migrate(db, { migrationsFolder: migrationsFolder() });
}
