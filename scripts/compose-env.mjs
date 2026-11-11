#!/usr/bin/env node
/**
 * Writes apps/api/.env for local development against the Compose services.
 *
 * Compose publishes PostgreSQL, Redis and MinIO on whatever host ports are
 * free, so this asks Compose where they landed, makes sure the development and
 * test databases exist, and records the URLs. A SESSION_SECRET already in the
 * file is kept, so rerunning this does not sign everyone out.
 *
 *   docker compose up -d postgres redis
 *   pnpm compose:env
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const ENV_FILE = new URL('../apps/api/.env', import.meta.url);
// Local development credentials from compose.yaml, not secrets.
const USER = 'myuser';
const PASSWORD = 'secret';
const DATABASES = { DATABASE_URL: 'residencia', TEST_DATABASE_URL: 'residencia_test' };

function compose(...args) {
  return execFileSync('docker', ['compose', ...args], { encoding: 'utf8' }).trim();
}

function hostPort(service, port) {
  try {
    const published = compose('port', service, String(port)).split('\n')[0];
    return published.slice(published.lastIndexOf(':') + 1);
  } catch {
    return null;
  }
}

const postgres = hostPort('postgres', 5432);
const redis = hostPort('redis', 6379);
if (!postgres || !redis) {
  console.error('Start the services first: docker compose up -d postgres redis');
  process.exit(1);
}

for (const name of Object.values(DATABASES)) {
  const exists = compose(
    'exec',
    '-T',
    'postgres',
    'psql',
    '-U',
    USER,
    '-d',
    'postgres',
    '-tAc',
    `SELECT 1 FROM pg_database WHERE datname = '${name}'`,
  );
  if (exists !== '1') {
    compose('exec', '-T', 'postgres', 'createdb', '-U', USER, name);
    console.log(`Created database ${name}`);
  }
}

const previous = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : '';
const keptSecret = /^SESSION_SECRET=(.+)$/m.exec(previous)?.[1];

const lines = [
  '# Written by `pnpm compose:env`; rerun it when Compose ports change.',
  `DATABASE_URL=postgresql://${USER}:${PASSWORD}@localhost:${postgres}/${DATABASES.DATABASE_URL}`,
  `REDIS_URL=redis://localhost:${redis}`,
  `SESSION_SECRET=${keptSecret ?? randomBytes(32).toString('base64url')}`,
  '# Local HTTP only: deployed instances must keep Secure cookies.',
  'SESSION_COOKIE_SECURE=false',
  `TEST_DATABASE_URL=postgresql://${USER}:${PASSWORD}@localhost:${postgres}/${DATABASES.TEST_DATABASE_URL}`,
  `TEST_REDIS_URL=redis://localhost:${redis}`,
];
const minio = hostPort('minio', 9000);
if (minio) {
  lines.push(`TEST_S3_ENDPOINT=http://localhost:${minio}`);
}
writeFileSync(ENV_FILE, `${lines.join('\n')}\n`);
console.log(`Wrote ${ENV_FILE.pathname}`);
