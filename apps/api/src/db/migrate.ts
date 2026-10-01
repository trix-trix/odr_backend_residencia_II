/** `pnpm db:migrate`: applies pending migrations to DATABASE_URL and exits. */
import { connectDatabase } from './client';
import { runMigrations } from './migrator';

const url = process.env['DATABASE_URL'];
if (!url) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}

const database = connectDatabase(url);
try {
  await runMigrations(database.db);
  console.log('Migrations applied');
} finally {
  await database.close();
}
