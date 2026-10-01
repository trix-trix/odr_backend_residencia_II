import { defineConfig } from 'drizzle-kit';

// Generating and checking migrations needs no database: drizzle-kit diffs the
// schema against the snapshots in drizzle/meta. Applying them is
// `pnpm db:migrate`, or the API itself at startup.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  strict: true,
  verbose: true,
});
