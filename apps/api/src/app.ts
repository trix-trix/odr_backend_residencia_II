import fastifyCookie from '@fastify/cookie';
import fastifyMultipart from '@fastify/multipart';
import fastifySession from '@fastify/session';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import secureJson from 'secure-json-parse';

import { registerAccessControl } from './adapters/http/access';
import { attachmentRoutes } from './adapters/http/attachment-routes';
import { authRoutes } from './adapters/http/auth-routes';
import { registerErrorHandling } from './adapters/http/errors';
import { govBrRoutes } from './adapters/http/govbr-routes';
import { healthRoutes } from './adapters/http/health-routes';
import type { GovBrClient } from './adapters/security/govbr';
import { Argon2PasswordHasher } from './adapters/security/argon2-password-hasher';
import { RedisSessionStore, type SessionRedis } from './adapters/security/redis-session-store';
import { SESSION_COOKIE } from './adapters/security/session';
import type { Config } from './config';
import type { PasswordHasher } from './core/ports/password-hasher';
import type { StoragePort } from './core/ports/storage';
import { Attachments } from './core/services/attachments';
import { ConsumerAccounts } from './core/services/consumer-accounts';
import { EmployeeAccess } from './core/services/employee-access';
import type { Database } from './db/client';

export interface AppDependencies {
  readonly config: Config;
  readonly db: Database;
  readonly redis: SessionRedis & { ping(): Promise<unknown> };
  readonly storage: StoragePort;
  /** Null when no Gov.br client is configured: staff login is then not installed. */
  readonly govBr: GovBrClient | null;
  readonly passwords?: PasswordHasher;
  readonly logger?: FastifyServerOptions['logger'];
}

/**
 * The HTTP application, wired but not listening. Tests build it with their own
 * dependencies; `main.ts` builds it with the configured ones.
 */
export async function buildApp(deps: AppDependencies): Promise<FastifyInstance> {
  const { config, db, redis, storage } = deps;
  const app = Fastify({
    logger: deps.logger ?? { level: config.logLevel },
    trustProxy: config.trustProxy,
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // An empty JSON body reads as no body, so a client that sets the content
  // type on every request can still call routes that take none.
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => {
    try {
      done(null, body === '' ? undefined : secureJson.parse(body));
    } catch (error) {
      done(Object.assign(error as Error, { statusCode: 400 }), undefined);
    }
  });

  await app.register(fastifyCookie);
  await app.register(fastifySession, {
    secret: config.session.secret,
    cookieName: SESSION_COOKIE,
    store: new RedisSessionStore(redis, config.session.namespace, config.session.timeoutSeconds),
    // A visitor gets no session until something needs one, such as a CSRF token.
    saveUninitialized: false,
    // Every request rewrites the session, which resets its expiry in Redis.
    rolling: true,
    // No Max-Age: the cookie lasts the browser session, and Redis expiry
    // enforces the inactivity timeout.
    cookie: { httpOnly: true, sameSite: 'lax', secure: config.session.cookieSecure, path: '/' },
  });
  await app.register(fastifyMultipart, {
    // One byte past the limit, so the service sees an oversized file and says
    // precisely why, while anything larger stops at the transport.
    limits: { fileSize: config.attachments.maxFileBytes + 1, files: 1, fields: 10, parts: 20 },
  });

  registerAccessControl(app);
  registerErrorHandling(app);
  app.addHook('onSend', async (_request, reply) => {
    // Spring Security's default response headers; routes may set their own.
    if (!reply.hasHeader('cache-control')) {
      reply.header('Cache-Control', 'no-cache, no-store, max-age=0, must-revalidate');
      reply.header('Pragma', 'no-cache');
      reply.header('Expires', '0');
    }
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('X-XSS-Protection', '0');
  });

  const passwords = deps.passwords ?? new Argon2PasswordHasher();
  const employees = new EmployeeAccess(db);
  await app.register(healthRoutes, { db, pingRedis: () => redis.ping() });
  await app.register(authRoutes, { accounts: new ConsumerAccounts(db, passwords) });
  await app.register(attachmentRoutes, {
    attachments: new Attachments(db, storage, config.attachments, app.log),
  });
  if (deps.govBr) {
    await app.register(govBrRoutes, { govBr: deps.govBr, employees });
  }
  return app;
}
