import fastifyCookie from '@fastify/cookie';
import CSRF from '@fastify/csrf';
import fastifySession, { type SessionStore } from '@fastify/session';
import { CSRF_HEADER_NAME } from '@residencia/contracts';
import type { FastifyReply, FastifyRequest, Session } from 'fastify';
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
function redisStore(redis: Redis, namespace: string, ttlSeconds: number): SessionStore {
  const key = (id: string) => `${namespace}:sessions:${id}`;
  return {
    set(id, session, done) {
      redis
        .set(key(id), JSON.stringify(session), { expiration: { type: 'EX', value: ttlSeconds } })
        .then(() => done(), done);
    },
    get(id, done) {
      redis.get(key(id)).then((stored) => {
        try {
          done(null, stored === null ? null : (JSON.parse(stored) as Session));
        } catch {
          done(null, null);
        }
      }, done);
    },
    destroy(id, done) {
      redis.del(key(id)).then(() => done(), done);
    },
  };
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
  await request.session.regenerate();
  request.session.account = account;
}

export async function signOut(request: FastifyRequest, reply: FastifyReply) {
  await request.session.destroy();
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

/**
 * Ends a session the account behind it can no longer use, mid-request. Unlike `signOut` it leaves
 * a usable (empty, unsaved-cookie) session on the request, because the route that follows may be
 * a login, which needs one: the old id is deleted from the store and the browser's cookie is
 * cleared. The empty replacement is never handed to the browser and expires with the timeout.
 */
export async function endSession(request: FastifyRequest) {
  await request.session.regenerate();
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
