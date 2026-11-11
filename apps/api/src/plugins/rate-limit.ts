import { httpErrors } from '@fastify/sensible';
import type { FastifyInstance, FastifyRequest } from 'fastify';

/**
 * A fixed-window limit in Redis, shared by every API instance. Keyed by account
 * when signed in, else by IP; `keyBy: 'ip'` always uses the IP. Endpoints that
 * mint accounts or take credentials need that: a caller who can create an
 * account on demand would otherwise get a fresh bucket each time. Use as a
 * route's preHandler.
 */
export function rateLimit(
  app: FastifyInstance,
  options: { name: string; max: number; windowSeconds: number; keyBy?: 'account' | 'ip' },
) {
  return async (request: FastifyRequest) => {
    const who = options.keyBy === 'ip' ? request.ip : (request.account?.id ?? request.ip);
    const window = Math.floor(Date.now() / 1000 / options.windowSeconds);
    const key = `${app.config.session.namespace}:rate:${options.name}:${who}:${window}`;
    // The expiry is set with the key, so a failure between the two commands cannot leave a
    // counter that never expires; NX keeps later requests from extending the window.
    await app.redis.set(key, '0', {
      expiration: { type: 'EX', value: options.windowSeconds },
      condition: 'NX',
    });
    const count = await app.redis.incr(key);
    if (count > options.max) {
      throw httpErrors.tooManyRequests('Too many requests; try again shortly');
    }
  };
}
