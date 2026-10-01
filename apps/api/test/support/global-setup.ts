import pg from 'pg';

import { connectDatabase } from '../../src/db/client';
import { runMigrations } from '../../src/db/migrator';
import { TEST_DATABASE_URL } from './environment';

/**
 * Creates the test database when it is missing and applies every migration, so
 * the integration tests run against exactly the schema production gets.
 */
export default async function setup(): Promise<void> {
  const url = new URL(TEST_DATABASE_URL);
  const name = decodeURIComponent(url.pathname.slice(1));
  const server = new URL(url);
  server.pathname = '/postgres';

  const admin = new pg.Client({ connectionString: server.href });
  await admin.connect();
  try {
    const found = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (found.rowCount === 0) {
      await admin.query(`CREATE DATABASE "${name.replaceAll('"', '""')}"`);
    }
  } finally {
    await admin.end();
  }

  const database = connectDatabase(TEST_DATABASE_URL);
  try {
    await runMigrations(database.db);
  } finally {
    await database.close();
  }
}
