import { defineConfig } from 'vitest/config';

// The same .env `pnpm compose:env` writes for development carries the test
// URLs too. Variables already set in the environment win.
try {
  process.loadEnvFile('.env');
} catch {
  // No file: the defaults in test/support/environment.ts apply.
}

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['test/**/*.test.ts'],
          exclude: ['test/**/*.integration.test.ts'],
        },
      },
      {
        // Real PostgreSQL, Redis and storage, so one file at a time: they share
        // the test database and session namespace.
        test: {
          name: 'integration',
          include: ['test/**/*.integration.test.ts'],
          globalSetup: ['test/support/global-setup.ts'],
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});
