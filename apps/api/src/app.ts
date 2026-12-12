import sensible from '@fastify/sensible';
import websocket from '@fastify/websocket';
import { sql } from 'drizzle-orm';
import Fastify, { type FastifyRequest, type FastifyServerOptions } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import secureJson from 'secure-json-parse';

import type { AiClient } from './ai';
import type { Config } from './config';
import type { Database } from './db';
import type { RedisClient } from './lib/redis/client';
import type { Mailer } from './mail/types';
import { aiRoutes } from './modules/ai/routes';
import { aiSettingsRoutes } from './modules/ai/settings-routes';
import { mediationSettingsRoutes } from './modules/mediation/settings-routes';
import { attachmentRoutes } from './modules/attachments/routes';
import type { GovBrClient } from './modules/auth/govbr';
import { authRoutes } from './modules/auth/routes';
import { analyticsRoutes } from './modules/analytics/routes';
import { reportRoutes } from './modules/reports/routes';
import { conversationRoutes } from './modules/conversations/routes';
import { mediationRoutes } from './modules/mediation/routes';
import { scheduleNotificationDispatch } from './modules/notifications/dispatch';
import { ticketActionRoutes } from './modules/tickets/actions';
import { ticketRoutes } from './modules/tickets/routes';
import { notificationRoutes } from './modules/notifications/routes';
import { categoryRoutes } from './modules/categories/routes';
import { climateSurveyRoutes } from './modules/climate/routes';
import { companyBrandingRoutes } from './modules/companies/branding';
import { companyRoutes } from './modules/companies/routes';
import { employeeRoutes } from './modules/employees/routes';
import { roleRoutes } from './modules/roles/routes';
import { sectorRoutes } from './modules/sectors/routes';
import { surveyRoutes } from './modules/surveys/routes';
import { realtimeRoutes } from './modules/realtime/routes';
import auth from './plugins/auth';
import company from './plugins/company';
import db, { type Redis } from './plugins/db';
import errors from './plugins/errors';
import mail from './plugins/mail';
import redisInfra from './plugins/redis-infra';
import session from './plugins/session';
import storagePlugin from './plugins/storage';
import { LOCAL_STORAGE_PATH } from './storage/local';
import type { Storage } from './storage/types';
import { type SignatureProviderClient, createSignatureClient } from './signatures';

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
  // The decorated interface plus the list/pub-sub commands the queue and topic need; a real
  // node-redis client satisfies both.
  redis: Redis & RedisClient;
  storage: Storage;
  /** Overrides the default log mailer; tests pass a fake that records what was sent. */
  mailer?: Mailer;
  /** Replaces every company's AI client; tests pass fakes. */
  ai?: AiClient;
  /** Replaces `fetch` for company AI providers; tests pass fakes. */
  aiFetch?: typeof fetch;
  /** Overrides the electronic signature provider client; tests pass fakes. */
  signatures?: SignatureProviderClient;
  /** Null without a Gov.br client; staff login is then not installed. */
  govBr: GovBrClient | null;
  logger?: FastifyServerOptions['logger'];
  /** Overrides for WebSocket stream behavior in tests. */
  realtime?: { heartbeatIntervalMs?: number };
  /** Overrides for report export limits in tests. */
  reports?: { exportMaxRows?: number };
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
  await app.register(websocket, { options: { maxPayload: 1024 } });
  await app.register(errors);
  await app.register(db, { config, db: options.db, redis: options.redis });
  await app.register(redisInfra, { config, redis: options.redis });
  await app.register(session);
  await app.register(company);
  await app.register(auth);
  await app.register(storagePlugin, { storage: options.storage });
  await app.register(mail, { config, mailer: options.mailer });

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
  await app.register(companyBrandingRoutes);
  await app.register(categoryRoutes);
  await app.register(sectorRoutes);
  await app.register(employeeRoutes);
  await app.register(roleRoutes);
  await app.register(ticketRoutes);
  await app.register(ticketActionRoutes);
  await app.register(conversationRoutes);
  await app.register(realtimeRoutes, options.realtime ?? {});
  await app.register(mediationRoutes, {
    signatures: options.signatures ?? createSignatureClient(config.signatures),
  });
  await app.register(surveyRoutes);
  await app.register(climateSurveyRoutes);
  await app.register(notificationRoutes);
  await app.register(analyticsRoutes);
  await app.register(reportRoutes, options.reports ?? {});
  await app.register(authRoutes, { govBr: options.govBr });
  await app.register(attachmentRoutes);
  await app.register(aiRoutes, { override: options.ai, fetch: options.aiFetch });
  await app.register(aiSettingsRoutes);
  await app.register(mediationSettingsRoutes);

  // Background delivery of outbox notifications (poller + queue worker); no-op when intervals are 0.
  scheduleNotificationDispatch(app);

  return app;
}
