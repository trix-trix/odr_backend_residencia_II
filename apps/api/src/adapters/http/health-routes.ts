import { sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';

import type { Database } from '../../db/client';

/** Public liveness and dependency check, for load balancers and orchestration. */
export const healthRoutes: FastifyPluginAsync<{
  db: Database;
  pingRedis: () => Promise<unknown>;
}> = async (app, { db, pingRedis }) => {
  app.get('/health', { config: { access: 'public' } }, async (request, reply) => {
    try {
      await Promise.all([db.execute(sql`SELECT 1`), pingRedis()]);
      return { status: 'UP' };
    } catch (error) {
      request.log.error({ err: error }, 'Health check failed');
      return reply.code(503).send({ status: 'DOWN' });
    }
  });
};
