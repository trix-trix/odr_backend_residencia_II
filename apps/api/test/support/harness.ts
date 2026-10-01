import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { CSRF_HEADER_NAME } from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { createClient } from 'redis';
import { z } from 'zod';

import { employeePrincipal } from '../../src/adapters/security/principal';
import { SESSION_COOKIE, establishSession } from '../../src/adapters/security/session';
import { LocalFileStorage } from '../../src/adapters/storage/local-file-storage';
import { buildApp } from '../../src/app';
import { type Config, loadConfig } from '../../src/config';
import { type Database, connectDatabase } from '../../src/db/client';
import {
  attachment,
  category,
  consumer,
  conversation,
  employee,
  message,
  role,
  sector,
  ticket,
  ticketEvent,
} from '../../src/db/schema';
import { TEST_DATABASE_URL, TEST_REDIS_URL, TEST_SESSION_NAMESPACE } from './environment';

function connectRedis() {
  return createClient({ url: TEST_REDIS_URL });
}

export type Redis = ReturnType<typeof connectRedis>;

export interface Harness {
  readonly app: FastifyInstance;
  readonly config: Config;
  readonly db: Database;
  readonly redis: Redis;
  readonly storage: LocalFileStorage;
  /** The Redis key a session id is stored under. */
  sessionKey(sessionId: string): string;
  close(): Promise<void>;
}

/**
 * The application wired to the test database, test Redis namespace and a
 * scratch directory for attachments, with the limits shrunk to 64KB a file,
 * three files and 100KB a chamado so the limit tests reach them quickly.
 *
 * It adds two routes the real application lacks: a probe under /api/admin, and
 * a way to sign a persisted employee in. Staff can only sign in through
 * Gov.br, which a test cannot reach, so that route stands in for the callback
 * and establishes the very session the callback would.
 */
export async function startHarness(): Promise<Harness> {
  const storageRoot = mkdtempSync(path.join(tmpdir(), 'residencia-test-attachments-'));
  const config = loadConfig({
    DATABASE_URL: TEST_DATABASE_URL,
    REDIS_URL: TEST_REDIS_URL,
    SESSION_SECRET: 'a test secret that is long enough to sign cookies',
    SESSION_COOKIE_SECURE: 'false',
    SESSION_NAMESPACE: TEST_SESSION_NAMESPACE,
    STORAGE_LOCAL_ROOT: storageRoot,
    STORAGE_MAX_FILE_SIZE: '64KB',
    STORAGE_MAX_FILES_PER_TICKET: '3',
    STORAGE_MAX_TOTAL_SIZE_PER_TICKET: '100KB',
    LOG_LEVEL: 'silent',
  });
  const database = connectDatabase(TEST_DATABASE_URL);
  const redis = connectRedis();
  await redis.connect();
  const storage = new LocalFileStorage(storageRoot);

  const app = await buildApp({
    config,
    db: database.db,
    redis,
    storage,
    govBr: null,
    logger: false,
  });
  app.get('/api/admin/probe', () => ({ allowed: true }));
  app.get(
    '/__test/sign-in/employee/:id',
    { config: { access: 'public' }, schema: { params: z.object({ id: z.uuid() }) } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const [found] = await database.db
        .select({ employee, role })
        .from(employee)
        .innerJoin(role, eq(role.id, employee.roleId))
        .where(eq(employee.id, id));
      if (!found) {
        return reply.code(404).send();
      }
      await establishSession(request, employeePrincipal(found.employee, found.role));
      return reply.code(204).send();
    },
  );
  await app.ready();

  return {
    app,
    config,
    db: database.db,
    redis,
    storage,
    sessionKey: (sessionId) => `${TEST_SESSION_NAMESPACE}:sessions:${sessionId}`,
    async close() {
      await app.close();
      await redis.quit();
      await database.close();
      rmSync(storageRoot, { recursive: true, force: true });
    },
  };
}

/** Everything but the seeded roles, in dependency order. */
export async function clearDatabase(db: Database): Promise<void> {
  for (const table of [
    attachment,
    message,
    conversation,
    ticketEvent,
    ticket,
    category,
    employee,
    sector,
    consumer,
  ]) {
    await db.delete(table);
  }
}

/** Removes every stored attachment, leaving the root in place. */
export function clearStorage(storage: LocalFileStorage): void {
  rmSync(path.join(storage.root, 'tickets'), { recursive: true, force: true });
}

/**
 * A browser: keeps the SESSION cookie between requests and the CSRF token it
 * last fetched, and sends the token only when asked, so tests can omit it.
 */
export class Browser {
  cookie: string | undefined;
  csrfToken: string | undefined;
  /** The account id, once a test has signed this browser in. */
  id: string | undefined;
  /** Every session id this browser was given, for cleanup and assertions. */
  readonly sessionIds: string[] = [];

  constructor(private readonly app: FastifyInstance) {}

  async send(options: InjectOptions, withCsrf = false): Promise<LightMyRequestResponse> {
    const headers: Record<string, string> = { ...options.headers } as Record<string, string>;
    if (this.cookie) {
      headers['cookie'] = `${SESSION_COOKIE}=${encodeURIComponent(this.cookie)}`;
    }
    if (withCsrf && this.csrfToken) {
      headers[CSRF_HEADER_NAME] = this.csrfToken;
    }
    const response = await this.app.inject({ ...options, headers });
    const issued = response.cookies.find((cookie) => cookie.name === SESSION_COOKIE);
    if (issued) {
      const expired =
        issued.maxAge === 0 ||
        (issued.expires !== undefined && issued.expires.getTime() <= Date.now());
      this.cookie = expired ? undefined : issued.value;
      if (this.sessionId) {
        this.sessionIds.push(this.sessionId);
      }
    }
    return response;
  }

  get(url: string): Promise<LightMyRequestResponse> {
    return this.send({ method: 'GET', url });
  }

  post(url: string, payload?: object, withCsrf = true): Promise<LightMyRequestResponse> {
    return this.send(
      payload === undefined ? { method: 'POST', url } : { method: 'POST', url, payload },
      withCsrf,
    );
  }

  async csrf(): Promise<void> {
    const response = await this.get('/api/auth/csrf');
    this.csrfToken = response.json<{ token: string }>().token;
  }

  /** The session id inside the signed cookie value. */
  get sessionId(): string | undefined {
    return this.cookie?.slice(0, this.cookie.lastIndexOf('.'));
  }
}

export interface Part {
  readonly name: string;
  readonly filename?: string;
  readonly contentType?: string;
  readonly content: Buffer | string;
}

/** A multipart/form-data body, built by hand so tests control every byte. */
export function multipart(parts: readonly Part[]): {
  payload: Buffer;
  headers: Record<string, string>;
} {
  const boundary = `----residencia-test-${Math.random().toString(16).slice(2)}`;
  const chunks: Buffer[] = [];
  for (const part of parts) {
    let head = `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"`;
    if (part.filename !== undefined) {
      head += `; filename="${part.filename}"`;
    }
    head += '\r\n';
    if (part.contentType) {
      head += `Content-Type: ${part.contentType}\r\n`;
    }
    chunks.push(Buffer.from(`${head}\r\n`), Buffer.from(part.content), Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(chunks),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}
