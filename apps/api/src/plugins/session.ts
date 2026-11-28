import fastifyCookie from '@fastify/cookie';
import CSRF from '@fastify/csrf';
import fastifySession, { type SessionStore } from '@fastify/session';
import { CSRF_HEADER_NAME } from '@residencia/contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest, Session } from 'fastify';
import fp from 'fastify-plugin';

import type { Account } from '../modules/auth/account';
import type { PendingLogin } from '../modules/auth/govbr';
import type { Redis } from './db';

declare module 'fastify' {
  interface Session {
    account?: unknown;
    csrfSecret?: string;
    // The company the Gov.br login began for, remembered across the redirect to the provider.
    govBr?: PendingLogin & { companyId: string };
  }
}

// Same name Spring Session used, so clients needed no change.
export const SESSION_COOKIE = 'SESSION';

const tokens = CSRF({ userInfo: false });

// Keys are <namespace>:sessions:<id>. Each write resets the expiry, and the
// session is rewritten on every request, so the timeout measures inactivity.
export const sessionRedisKey = (namespace: string, id: string) => `${namespace}:sessions:${id}`;

function redisStore(redis: Redis, namespace: string, ttlSeconds: number): SessionStore {
  return {
    set(id, session, done) {
      redis
        .set(sessionRedisKey(namespace, id), JSON.stringify(session), {
          expiration: { type: 'EX', value: ttlSeconds },
        })
        .then(() => done(), done);
    },
    get(id, done) {
      redis.get(sessionRedisKey(namespace, id)).then((stored) => {
        try {
          done(null, stored === null ? null : (JSON.parse(stored) as Session));
        } catch {
          done(null, null);
        }
      }, done);
    },
    destroy(id, done) {
      redis.del(sessionRedisKey(namespace, id)).then(() => done(), done);
    },
  };
}

type CloseSessionSocket = (code: number, reason: string) => void;
const appSessionSockets = new WeakMap<FastifyInstance, Map<string, Set<CloseSessionSocket>>>();

function sessionSocketsFor(app: FastifyInstance) {
  let bySession = appSessionSockets.get(app);
  if (!bySession) {
    bySession = new Map();
    appSessionSockets.set(app, bySession);
  }
  return bySession;
}

/** Tracks an open WebSocket under its session so logout or revocation closes it right away. */
export function registerSessionSocket(
  app: FastifyInstance,
  sessionId: string,
  close: CloseSessionSocket,
) {
  const bySession = sessionSocketsFor(app);
  let sockets = bySession.get(sessionId);
  if (!sockets) {
    sockets = new Set();
    bySession.set(sessionId, sockets);
  }
  sockets.add(close);
  return () => {
    sockets.delete(close);
    if (sockets.size === 0) {
      bySession.delete(sessionId);
    }
  };
}

function closeSessionSockets(app: FastifyInstance, sessionId: string | undefined, reason: string) {
  if (!sessionId) return;
  const bySession = appSessionSockets.get(app);
  const sockets = bySession?.get(sessionId);
  if (!sockets) return;
  bySession?.delete(sessionId);
  for (const close of [...sockets]) {
    close(4401, reason);
  }
}

export default fp(
  async (app) => {
    const { session } = app.config;
    await app.register(fastifyCookie);
    await app.register(fastifySession, {
      secret: session.secret,
      cookieName: SESSION_COOKIE,
      store: redisStore(app.redis, session.namespace, session.timeoutSeconds),
      // No session for a visitor until something needs one, such as a CSRF token.
      saveUninitialized: false,
      rolling: true,
      // No Max-Age: a browser-session cookie; Redis expiry enforces the timeout.
      cookie: { httpOnly: true, sameSite: 'lax', secure: session.cookieSecure, path: '/' },
    });
  },
  { name: 'session', dependencies: ['db'] },
);

/**
 * Replaces the session rather than amending it, so the id rotates and the old
 * CSRF secret goes with it: a token or session id from before login is useless after.
 */
export async function signIn(request: FastifyRequest, account: Account) {
  const previousSessionId = request.session.sessionId;
  await request.session.regenerate();
  request.session.account = account;
  closeSessionSockets(request.server, previousSessionId, 'Session replaced');
}

export async function signOut(request: FastifyRequest, reply: FastifyReply) {
  const previousSessionId = request.session.sessionId;
  await request.session.destroy();
  reply.clearCookie(SESSION_COOKIE, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: request.server.config.session.cookieSecure,
  });
  closeSessionSockets(request.server, previousSessionId, 'Signed out');
}

/**
 * Ends a session the account behind it can no longer use, mid-request. Unlike `signOut` it leaves
 * a usable (empty, unsaved-cookie) session on the request, because the route that follows may be
 * a login, which needs one: the old id is deleted from the store and the browser's cookie is
 * cleared. The empty replacement is never handed to the browser and expires with the timeout.
 */
export async function endSession(request: FastifyRequest) {
  const previousSessionId = request.session.sessionId;
  await request.session.regenerate();
  closeSessionSockets(request.server, previousSessionId, 'Session ended');
}

export function csrfToken(request: FastifyRequest) {
  request.session.csrfSecret ??= tokens.secretSync();
  return { headerName: CSRF_HEADER_NAME, token: tokens.create(request.session.csrfSecret) };
}

export function hasValidCsrfToken(request: FastifyRequest) {
  const secret = request.session.csrfSecret;
  const token = request.headers[CSRF_HEADER_NAME.toLowerCase()];
  return typeof secret === 'string' && typeof token === 'string' && tokens.verify(secret, token);
}
