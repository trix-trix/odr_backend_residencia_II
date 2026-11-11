import { existsSync } from 'node:fs';
import path from 'node:path';

import { sql } from 'drizzle-orm';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

import * as schema from './schema';

export type Database = NodePgDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** A transaction, or the database itself. */
export type Executor = Database | Transaction;

// The role drizzle/0004 creates and secures the company-owned tables against.
const APP_ROLE = 'residencia_app';

/**
 * Runs `fn` in a transaction that sees one company's rows and no one else's.
 * Every query on a company-owned table in the request path goes through this.
 *
 * Row-level security applies to `residencia_app`, not to the connecting user,
 * which owns the tables (and is a superuser in development), so the role is
 * switched for the transaction. Outside it, queries run unrestricted: that is
 * how signup, company lookup and attachment maintenance work across companies,
 * and why they must never take a company id from a request body.
 *
 * Throwing rolls everything back, so work that must survive a failure (a row
 * deleted before an error is reported) belongs in a transaction of its own.
 */
export function withCompany<T>(
  db: Database,
  companyId: string,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL ROLE ${sql.identifier(APP_ROLE)}`);
    await tx.execute(sql`SELECT set_config('app.company_id', ${companyId}, true)`);
    return fn(tx);
  });
}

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

/**
 * A failed query as it may be logged: the SQLSTATE and the names of what it hit, never a value.
 * An Error, so the logger's error serializer prints it as one.
 */
export class DatabaseQueryFailure extends Error {
  code?: string;
  severity?: string;
  schema?: string;
  table?: string;
  column?: string;
  constraint?: string;
}

const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

/**
 * What may be logged about a failed query, or null if `error` is neither Drizzle's wrapper of one
 * nor a PostgreSQL error. Logging the error itself would write its bound parameters (a CPF, an
 * email, a password hash): Drizzle puts the query and `params` in the message, in its `query` and
 * `params` fields and in the stack's first line, and PostgreSQL's `detail` and some messages
 * quote the offending value. So only identifiers are kept: SQLSTATE, constraint, table, schema and
 * column, and the stack frames without their header.
 */
export function databaseErrorLog(error: unknown): DatabaseQueryFailure | null {
  let wrapped = false;
  let driver: Record<string, unknown> | null = null;
  let frames: string | undefined;
  let cause = error;
  for (let depth = 0; cause instanceof Error && depth < 10; depth++, cause = cause.cause) {
    if (cause instanceof DrizzleQueryError) {
      wrapped = true;
    }
    const { code } = cause as { code?: unknown };
    if (driver === null && typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) {
      driver = cause as unknown as Record<string, unknown>;
    }
    frames ??= cause.stack
      ?.split('\n')
      .filter((line) => /^\s+at /.test(line))
      .join('\n');
  }
  if (!wrapped && !driver) {
    return null;
  }
  const code = text(driver?.['code']);
  const failure = new DatabaseQueryFailure(
    code ? `Database query failed (SQLSTATE ${code})` : 'Database query failed',
  );
  failure.name = 'DatabaseQueryFailure';
  failure.stack = `${failure.name}: ${failure.message}${frames ? `\n${frames}` : ''}`;
  for (const field of ['code', 'severity', 'schema', 'table', 'column', 'constraint'] as const) {
    failure[field] = text(driver?.[field]);
  }
  return failure;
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
