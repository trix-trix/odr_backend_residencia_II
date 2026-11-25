#!/usr/bin/env node
/**
 * Writes apps/api/.env for local development against the Compose services.
 *
 * Compose publishes PostgreSQL, Redis, MinIO and Mailpit on whatever host ports
 * are free, so this asks Compose where they landed, makes sure the development
 * and test databases exist, and records the URLs. Existing custom settings
 * (SESSION_SECRET, STAFF_LOGIN_SIMULATION, AI_*, MAIL_*, GOVBR_*, etc.) are
 * preserved when the file is regenerated.
 *
 *   docker compose up -d postgres redis
 *   pnpm compose:env
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ENV_FILE = new URL('../apps/api/.env', import.meta.url);
// Local development credentials from compose.yaml, not secrets.
const USER = 'myuser';
const PASSWORD = 'secret';
const DATABASES = { DATABASE_URL: 'residencia', TEST_DATABASE_URL: 'residencia_test' };

const LOCAL_SMTP_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);
const MAILPIT_HEADER = '# Local Mailpit SMTP (docker compose --profile mail up -d mailpit).';

function stripQuotes(value) {
  const trimmed = (value ?? '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/** Parses non-comment `KEY=VALUE` lines from a dotenv file, preserving key order. */
export function parseEnvEntries(content) {
  const entries = new Map();
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = rawLine.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = rawLine.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    const value = rawLine.slice(eqIndex + 1);
    entries.set(key, value);
  }
  return entries;
}

/** True when `host` is unset or points to loopback, meaning local Mailpit may configure SMTP. */
export function isLocalSmtpHost(host) {
  const normalized = stripQuotes(host).toLowerCase();
  return normalized === '' || LOCAL_SMTP_HOSTS.has(normalized);
}

/**
 * Produces the regenerated `apps/api/.env` contents, updating Compose-managed
 * connection endpoints while preserving user-configured optional variables.
 */
export function buildComposeEnv({
  previous = '',
  postgresPort,
  redisPort,
  minioPort = null,
  mailpitSmtpPort = null,
  generateSecret = () => randomBytes(32).toString('base64url'),
}) {
  const existing = parseEnvEntries(previous);
  const keptSecret = existing.get('SESSION_SECRET')?.trim() || undefined;
  const keptCookieSecure = existing.get('SESSION_COOKIE_SECURE')?.trim() || undefined;

  const lines = [
    '# Written by `pnpm compose:env`; rerun it when Compose ports change.',
    `DATABASE_URL=postgresql://${USER}:${PASSWORD}@localhost:${postgresPort}/${DATABASES.DATABASE_URL}`,
    `REDIS_URL=redis://localhost:${redisPort}`,
    `SESSION_SECRET=${keptSecret ?? generateSecret()}`,
    '# Local HTTP only: deployed instances must keep Secure cookies.',
    `SESSION_COOKIE_SECURE=${keptCookieSecure ?? 'false'}`,
    `TEST_DATABASE_URL=postgresql://${USER}:${PASSWORD}@localhost:${postgresPort}/${DATABASES.TEST_DATABASE_URL}`,
    `TEST_REDIS_URL=redis://localhost:${redisPort}`,
  ];

  const managedKeys = new Set([
    'DATABASE_URL',
    'REDIS_URL',
    'SESSION_SECRET',
    'SESSION_COOKIE_SECURE',
    'TEST_DATABASE_URL',
    'TEST_REDIS_URL',
    'TEST_S3_ENDPOINT',
  ]);

  if (minioPort) {
    lines.push(`TEST_S3_ENDPOINT=http://localhost:${minioPort}`);
  }

  const wasMailpitManaged = previous.split(/\r?\n/).some((line) => line.trim() === MAILPIT_HEADER);
  const existingMailHost = existing.get('MAIL_SMTP_HOST') ?? '';
  const hasCustomRemoteSmtp = !isLocalSmtpHost(existingMailHost);
  const mailpitConfigured = Boolean(mailpitSmtpPort) && !hasCustomRemoteSmtp;
  const skippedMailpitForCustomSmtp = Boolean(mailpitSmtpPort) && hasCustomRemoteSmtp;

  if (mailpitConfigured) {
    lines.push(
      MAILPIT_HEADER,
      'MAIL_TRANSPORT=smtp',
      'MAIL_SMTP_HOST=localhost',
      `MAIL_SMTP_PORT=${mailpitSmtpPort}`,
      'MAIL_SMTP_SECURE=false',
    );
    managedKeys.add('MAIL_TRANSPORT');
    managedKeys.add('MAIL_SMTP_HOST');
    managedKeys.add('MAIL_SMTP_PORT');
    managedKeys.add('MAIL_SMTP_SECURE');
  } else if (!mailpitSmtpPort && wasMailpitManaged && !hasCustomRemoteSmtp) {
    // Drop Mailpit-generated SMTP settings once Mailpit stops so the API falls back cleanly.
    managedKeys.add('MAIL_TRANSPORT');
    managedKeys.add('MAIL_SMTP_HOST');
    managedKeys.add('MAIL_SMTP_PORT');
    managedKeys.add('MAIL_SMTP_SECURE');
  }

  const preserved = [];
  for (const [key, value] of existing.entries()) {
    if (!managedKeys.has(key)) {
      preserved.push(`${key}=${value}`);
    }
  }
  if (preserved.length > 0) {
    lines.push('# Preserved custom settings.', ...preserved);
  }

  return {
    content: `${lines.join('\n')}\n`,
    mailpitConfigured,
    skippedMailpitForCustomSmtp,
  };
}

function compose(...args) {
  return execFileSync('docker', ['compose', ...args], { encoding: 'utf8' }).trim();
}

function runningServices() {
  try {
    const output = compose('ps', '--services', '--status', 'running');
    return new Set(
      output
        .split(/\r?\n/)
        .map((service) => service.trim())
        .filter(Boolean),
    );
  } catch {
    return new Set();
  }
}

function hostPort(service, port) {
  try {
    const published = compose('port', service, String(port)).split('\n')[0];
    if (!published) return null;
    const colon = published.lastIndexOf(':');
    return colon >= 0 ? published.slice(colon + 1) : null;
  } catch {
    return null;
  }
}

function main() {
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

  const running = runningServices();
  const minioPort = running.has('minio') ? hostPort('minio', 9000) : null;
  const mailpitRunning = running.has('mailpit');
  const mailpitSmtpPort = mailpitRunning ? hostPort('mailpit', 1025) : null;
  const mailpitUiPort = mailpitRunning ? hostPort('mailpit', 8025) : null;

  const previous = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : '';
  const result = buildComposeEnv({
    previous,
    postgresPort: postgres,
    redisPort: redis,
    minioPort,
    mailpitSmtpPort,
  });

  writeFileSync(ENV_FILE, result.content);
  console.log(`Wrote ${ENV_FILE.pathname}`);
  if (mailpitUiPort) {
    console.log(`Mailpit Web UI: http://localhost:${mailpitUiPort}`);
    if (result.skippedMailpitForCustomSmtp) {
      console.log('Kept existing non-local MAIL_SMTP_HOST instead of switching to Mailpit.');
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main();
}
