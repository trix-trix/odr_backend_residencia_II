// `pnpm db:migrate`: apply pending migrations to DATABASE_URL and exit.
import { connectDatabase, runMigrations } from './index';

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
