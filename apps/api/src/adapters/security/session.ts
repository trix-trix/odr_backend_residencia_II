import CSRF from '@fastify/csrf';
import { CSRF_HEADER_NAME } from '@residencia/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { AccountPrincipal } from './principal';

declare module 'fastify' {
  interface Session {
    /** The signed-in account; absent for a visitor. */
    account?: unknown;
    /** The secret CSRF tokens are derived from; replaced with the session on login. */
    csrfSecret?: string;
    /** A Gov.br login in flight, between the redirect out and the callback. */
    govBr?: { state: string; nonce: string; codeVerifier: string };
  }
}

/** The session cookie. Spring Session used the same name, so clients need no change. */
export const SESSION_COOKIE = 'SESSION';

// Tokens bound to the session secret alone, not to a user identifier.
const tokens = CSRF({ userInfo: false });

/** The signed-in account, or null for a visitor or a session that no longer parses. */
export function currentPrincipal(request: FastifyRequest): AccountPrincipal | null {
  const parsed = AccountPrincipal.safeParse(request.session.account);
  return parsed.success ? parsed.data : null;
}

/**
 * Signs a verified account in. The session is replaced rather than amended, so
 * its id rotates and the CSRF secret goes with the old one: a token fetched
 * before login is useless after it, and a session id planted before login
 * grants nothing.
 */
export async function establishSession(
  request: FastifyRequest,
  principal: AccountPrincipal,
): Promise<void> {
  await request.session.regenerate();
  request.session.account = principal;
}

/** Ends the session in Redis and tells the browser to drop its cookie. */
export async function endSession(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await request.session.destroy();
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** A CSRF token for this session, creating the session's secret on first use. */
export function csrfToken(request: FastifyRequest): { headerName: string; token: string } {
  request.session.csrfSecret ??= tokens.secretSync();
  return { headerName: CSRF_HEADER_NAME, token: tokens.create(request.session.csrfSecret) };
}

/** Whether the request carries a token minted from this session's secret. */
export function hasValidCsrfToken(request: FastifyRequest): boolean {
  const secret = request.session.csrfSecret;
  const token = request.headers[CSRF_HEADER_NAME.toLowerCase()];
  return typeof secret === 'string' && typeof token === 'string' && tokens.verify(secret, token);
}
