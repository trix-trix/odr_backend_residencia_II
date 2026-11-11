/**
 * Where the integration tests find their services. `pnpm compose:env` writes
 * these into apps/api/.env; without it they default to the standard ports.
 */
export const TEST_DATABASE_URL =
  process.env['TEST_DATABASE_URL'] ?? 'postgresql://myuser:secret@localhost:5432/residencia_test';

export const TEST_REDIS_URL = process.env['TEST_REDIS_URL'] ?? 'redis://localhost:6379';

/** Kept apart from development sessions, so tests never sign anyone out. */
export const TEST_SESSION_NAMESPACE = 'residencia:test:session';

/** Kept apart from development queues, topics and caches. */
export const TEST_REDIS_NAMESPACE = 'residencia:test';

/** Set only where MinIO runs; the S3 tests are skipped without it. */
export const TEST_S3_ENDPOINT = process.env['TEST_S3_ENDPOINT'] || undefined;
export const TEST_S3_BUCKET = process.env['TEST_S3_BUCKET'] || 'residencia-test-attachments';
export const TEST_S3_ACCESS_KEY = process.env['TEST_S3_ACCESS_KEY'] || 'residencia';
export const TEST_S3_SECRET_KEY = process.env['TEST_S3_SECRET_KEY'] || 'residencia-secret';
