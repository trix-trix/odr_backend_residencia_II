import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { COMPANY_HEADER_NAME, CSRF_HEADER_NAME } from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import type {
  FastifyInstance,
  FastifyServerOptions,
  InjectOptions,
  LightMyRequestResponse,
} from 'fastify';
import { createClient } from 'redis';
import { z } from 'zod';

import type { AiClient } from '../../src/ai';
import { buildApp } from '../../src/app';
import { type Config, loadConfig } from '../../src/config';
import { type Database, connectDatabase, withCompany } from '../../src/db';
import { staffAccount } from '../../src/modules/auth/account';
import type { GovBrClient } from '../../src/modules/auth/govbr';
import { companyOf } from '../../src/plugins/company';
import { SESSION_COOKIE, signIn } from '../../src/plugins/session';
import { createStorage } from '../../src/plugins/storage';
import type { Storage } from '../../src/storage/types';
import type { MailMessage, Mailer } from '../../src/mail/types';
import {
  type Company,
  agreement,
  agreementAcceptance,
  agreementSignedDocument,
  climateSurvey,
  climateSurveyAnswer,
  climateSurveyParticipation,
  climateSurveyQuestion,
  mediation,
  notification,
  notificationOutbox,
  satisfactionSurvey,
  attachment,
  auditLog,
  category,
  passwordResetToken,
  company,
  companyAiSettings,
  companyBranding,
  companyMediationSettings,
  consumer,
  conversation,
  employee,
  message,
  role,
  sector,
  ticket,
  ticketEvent,
} from '../../src/db/schema';
import {
  TEST_DATABASE_URL,
  TEST_REDIS_NAMESPACE,
  TEST_REDIS_URL,
  TEST_SESSION_NAMESPACE,
} from './environment';
import { insertCompany } from './fixtures';

/** The company every harness browser speaks for unless a test says otherwise. */
export const TEST_COMPANY_SLUG = 'test-company';

function connectRedis() {
  return createClient({ url: TEST_REDIS_URL });
}

export type Redis = ReturnType<typeof connectRedis>;

/** A mailer that records what it was asked to send; set `fail` to make every send throw. */
export interface RecordingMailer extends Mailer {
  readonly sent: MailMessage[];
  fail: boolean;
}

export function createRecordingMailer(): RecordingMailer {
  const sent: MailMessage[] = [];
  return {
    sent,
    fail: false,
    async send(message) {
      if (this.fail) {
        throw new Error('mailer failure (test)');
      }
      sent.push(message);
    },
  };
}

export interface Harness {
  readonly app: FastifyInstance;
  readonly config: Config;
  readonly db: Database;
  readonly redis: Redis;
  readonly storage: Storage;
  /** The mailer the dispatch worker uses; inspect `.sent` or set `.fail` in tests. */
  readonly mailer: RecordingMailer;
  /** The harness company, with its seeded roles; recreated by `reset`. */
  readonly company: Company;
  /** Where the local store keeps files. */
  readonly storageRoot: string;
  /** The Redis key a session id is stored under. */
  sessionKey(sessionId: string): string;
  /** Empties the database and creates the harness company again. */
  reset(): Promise<Company>;
  /** A browser that sends the harness company's slug. */
  browser(): Browser;
  close(): Promise<void>;
}

/**
 * The app against the test database, a test Redis namespace and a scratch
 * directory, with limits shrunk (64KB a file, three files and 100KB a chamado,
 * ten upload URLs a minute) and background maintenance off; tests run it.
 *
 * Adds two routes: a probe under /api/admin, and a stand-in for the Gov.br
 * callback that signs a persisted employee of the request's company in with
 * the same session.
 */
export async function startHarness(
  env: Record<string, string> = {},
  extras: {
    govBr?: GovBrClient;
    ai?: AiClient;
    aiFetch?: typeof fetch;
    logger?: FastifyServerOptions['logger'];
    realtime?: { heartbeatIntervalMs?: number };
    reports?: { exportMaxRows?: number };
  } = {},
): Promise<Harness> {
  const storageRoot = mkdtempSync(path.join(tmpdir(), 'residencia-test-attachments-'));
  const config = loadConfig({
    DATABASE_URL: TEST_DATABASE_URL,
    REDIS_URL: TEST_REDIS_URL,
    SESSION_SECRET: 'a test secret that is long enough to sign cookies',
    SESSION_COOKIE_SECURE: 'false',
    SESSION_NAMESPACE: TEST_SESSION_NAMESPACE,
    REDIS_NAMESPACE: TEST_REDIS_NAMESPACE,
    STORAGE_LOCAL_ROOT: storageRoot,
    ATTACHMENT_MAX_FILE_SIZE: '64KB',
    ATTACHMENT_MAX_FILES_PER_TICKET: '3',
    ATTACHMENT_MAX_TOTAL_SIZE_PER_TICKET: '100KB',
    ATTACHMENT_UPLOAD_RATE_LIMIT: '10',
    AUTH_LOGIN_RATE_LIMIT: '1000',
    AUTH_KEY_RATE_LIMIT: '1000',
    AUTH_REGISTER_RATE_LIMIT: '1000',
    AUTH_ANONYMOUS_RATE_LIMIT: '1000',
    AUTH_PASSWORD_RESET_RATE_LIMIT: '1000',
    COMPANY_SIGNUP_RATE_LIMIT: '1000',
    ATTACHMENT_MAINTENANCE_INTERVAL_SECONDS: '0',
    MEDIATION_DEADLINE_SWEEP_INTERVAL_SECONDS: '0',
    // Background queue/outbox runners off: tests drain the queue and poll the outbox by hand.
    QUEUE_WORKER_INTERVAL_SECONDS: '0',
    NOTIFICATION_DISPATCH_INTERVAL_SECONDS: '0',
    LOG_LEVEL: 'silent',
    ...env,
  });
  const database = connectDatabase(TEST_DATABASE_URL);
  const redis = connectRedis();
  await redis.connect();
  const storage = await createStorage(config);
  const mailer = createRecordingMailer();

  const app = await buildApp({
    config,
    db: database.db,
    redis,
    storage,
    mailer,
    govBr: extras.govBr ?? null,
    ai: extras.ai,
    aiFetch: extras.aiFetch,
    logger: extras.logger ?? false,
    realtime: extras.realtime,
    reports: extras.reports,
  });
  app.get('/api/admin/probe', () => ({ allowed: true }));
  app.get(
    '/__test/sign-in/employee/:id',
    { config: { access: 'public' }, schema: { params: z.object({ id: z.uuid() }) } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const [found] = await withCompany(database.db, companyOf(request).id, (tx) =>
        tx
          .select({ employee, role })
          .from(employee)
          .innerJoin(role, eq(role.id, employee.roleId))
          .where(eq(employee.id, id)),
      );
      if (!found) {
        return reply.code(404).send();
      }
      await signIn(request, staffAccount(found.employee, found.role));
      return reply.code(204).send();
    },
  );
  await app.ready();

  const harness: { -readonly [K in keyof Harness]: Harness[K] } = {
    app,
    config,
    db: database.db,
    redis,
    storage,
    mailer,
    storageRoot,
    company: undefined as unknown as Company,
    sessionKey: (sessionId) => `${TEST_SESSION_NAMESPACE}:sessions:${sessionId}`,
    async reset() {
      await clearDatabase(database.db);
      harness.company = await insertCompany(database.db, TEST_COMPANY_SLUG);
      return harness.company;
    },
    browser: () => new Browser(app, TEST_COMPANY_SLUG),
    async close() {
      await app.close();
      await redis.quit();
      await database.close();
      rmSync(storageRoot, { recursive: true, force: true });
    },
  };
  await harness.reset();
  return harness;
}

/** Every row, in dependency order. */
export async function clearDatabase(db: Database): Promise<void> {
  for (const table of [
    climateSurveyAnswer,
    climateSurveyParticipation,
    climateSurveyQuestion,
    climateSurvey,
    auditLog,
    notification,
    notificationOutbox,
    satisfactionSurvey,
    attachment,
    message,
    agreementSignedDocument,
    agreementAcceptance,
    agreement,
    mediation,
    conversation,
    ticketEvent,
    ticket,
    category,
    employee,
    sector,
    passwordResetToken,
    consumer,
    role,
    companyBranding,
    companyAiSettings,
    companyMediationSettings,
    company,
  ]) {
    await db.delete(table);
  }
}

/** Removes every stored attachment, leaving the root in place. */
export function clearStorage(root: string): void {
  rmSync(path.join(root, 'companies'), { recursive: true, force: true });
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

  constructor(
    private readonly app: FastifyInstance,
    /** The slug sent as X-Company; null sends none. */
    public company: string | null = TEST_COMPANY_SLUG,
  ) {}

  async send(options: InjectOptions, withCsrf = false): Promise<LightMyRequestResponse> {
    const headers: Record<string, string> = { ...options.headers } as Record<string, string>;
    if (this.company !== null && !(COMPANY_HEADER_NAME in headers)) {
      headers[COMPANY_HEADER_NAME] = this.company;
    }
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
