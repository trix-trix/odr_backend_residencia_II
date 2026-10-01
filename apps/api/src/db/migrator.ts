import { existsSync } from 'node:fs';
import path from 'node:path';

import { migrate } from 'drizzle-orm/node-postgres/migrator';

import type { Database } from './client';

/**
 * The generated SQL migrations in `apps/api/drizzle`. Found by walking up from
 * this module rather than by a fixed relative path, because the module runs
 * from `src/db/` under tsx and Vitest but from a bundle in `dist/` in production.
 */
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

/** Applies every migration not yet recorded in `drizzle.__drizzle_migrations`. */
export async function runMigrations(db: Database): Promise<void> {
  await migrate(db, { migrationsFolder: migrationsFolder() });
}
