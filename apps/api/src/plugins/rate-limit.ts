import { httpErrors } from '@fastify/sensible';
import type { FastifyInstance, FastifyRequest } from 'fastify';

/**
 * A fixed-window limit in Redis, shared by every API instance. Keyed by account
 * when signed in, else by IP. Use as a route's preHandler.
 */
export function rateLimit(
  app: FastifyInstance,
  options: { name: string; max: number; windowSeconds: number },
) {
  return async (request: FastifyRequest) => {
    const who = request.account?.id ?? request.ip;
    const window = Math.floor(Date.now() / 1000 / options.windowSeconds);
    const key = `${app.config.session.namespace}:rate:${options.name}:${who}:${window}`;
    const count = await app.redis.incr(key);
    if (count === 1) {
      await app.redis.expire(key, options.windowSeconds);
    }
    if (count > options.max) {
      throw httpErrors.tooManyRequests('Too many requests; try again shortly');
    }
  };
}
