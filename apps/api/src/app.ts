import sensible from '@fastify/sensible';
import { sql } from 'drizzle-orm';
import Fastify, { type FastifyRequest, type FastifyServerOptions } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import secureJson from 'secure-json-parse';

import type { Config } from './config';
import type { Database } from './db';
import { attachmentRoutes } from './modules/attachments/routes';
import { installationRoutes } from './modules/installation/installation.routes';
import type { GovBrClient } from './modules/auth/govbr';
import { authRoutes } from './modules/auth/routes';
import { conversationRoutes } from './modules/conversations/routes';
import { ticketActionRoutes } from './modules/tickets/actions';
import { ticketRoutes } from './modules/tickets/routes';
import { notificationRoutes } from './modules/notifications/routes';
import { categoryRoutes } from './modules/categories/routes';
import { companyRoutes } from './modules/companies/routes';
import { employeeRoutes } from './modules/employees/routes';
import { roleRoutes } from './modules/roles/routes';
import { sectorRoutes } from './modules/sectors/routes';
import auth from './plugins/auth';
import company from './plugins/company';
import db, { type Redis } from './plugins/db';
import errors from './plugins/errors';
import session from './plugins/session';
import storagePlugin from './plugins/storage';
import { LOCAL_STORAGE_PATH } from './storage/local';
import type { Storage } from './storage/types';

const TOKEN_PARAM = /([?&]token=)[^&#]*/;

/** The local storage URLs carry a bearer token (and the storage key) in the query: never log it. */
export function redactUrl(url: string): string {
  return url.startsWith(LOCAL_STORAGE_PATH) ? url.replace(TOKEN_PARAM, '$1<redacted>') : url;
}

function withRedactedRequests(logger: NonNullable<AppOptions['logger']>) {
  if (typeof logger !== 'object') {
    return logger;
  }
  return {
    ...logger,
    serializers: {
      // Fastify's own request fields, with the URL redacted.
      req: (request: FastifyRequest) => ({
        method: request.method,
        url: redactUrl(request.url),
        host: request.host,
        remoteAddress: request.ip,
        remotePort: request.socket.remotePort,
      }),
      ...(logger as { serializers?: object }).serializers,
    },
  };
}

export interface AppOptions {
  config: Config;
  db: Database;
  redis: Redis;
  storage: Storage;
  /** Null without a Gov.br client; staff login is then not installed. */
  govBr: GovBrClient | null;
  logger?: FastifyServerOptions['logger'];
}

/** The app, wired but not listening. Tests build it with their own dependencies. */
export async function buildApp(options: AppOptions) {
  const { config } = options;
  const app = Fastify({
    logger: withRedactedRequests(options.logger ?? { level: config.logLevel }),
    trustProxy: config.trustProxy,
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // An empty JSON body reads as no body, so clients that always send the
  // content type can still call routes that take none.
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => {
    try {
      done(null, body === '' ? undefined : secureJson.parse(body));
    } catch (error) {
      done(Object.assign(error as Error, { statusCode: 400 }), undefined);
    }
  });

  // Spring Security's default headers; routes may set their own Cache-Control.
  app.addHook('onSend', async (_request, reply) => {
    if (!reply.hasHeader('cache-control')) {
      reply.header('Cache-Control', 'no-cache, no-store, max-age=0, must-revalidate');
    }
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
  });

  await app.register(sensible);
  await app.register(errors);
  await app.register(db, { config, db: options.db, redis: options.redis });
  await app.register(session);
  await app.register(company);
  await app.register(auth);
  await app.register(storagePlugin, { storage: options.storage });

  app.get('/health', { config: { access: 'public', company: 'none' } }, async (request, reply) => {
    try {
      await Promise.all([app.db.execute(sql`SELECT 1`), app.redis.ping()]);
      return { status: 'UP' };
    } catch (error) {
      request.log.error({ err: error }, 'Health check failed');
      return reply.code(503).send({ status: 'DOWN' });
    }
  });
  await app.register(companyRoutes);
  await app.register(categoryRoutes);
  await app.register(sectorRoutes);
  await app.register(employeeRoutes);
  await app.register(roleRoutes);
  await app.register(ticketRoutes);
  await app.register(ticketActionRoutes);
  await app.register(conversationRoutes);
  await app.register(notificationRoutes);
  await app.register(authRoutes, { govBr: options.govBr });
  await app.register(attachmentRoutes);
  await app.register(installationRoutes);

  return app;
}
