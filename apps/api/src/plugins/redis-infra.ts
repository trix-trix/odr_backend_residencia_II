import fp from 'fastify-plugin';

import type { Config } from '../config';
import { type Cache, createCache } from '../lib/redis/cache';
import type { RedisClient } from '../lib/redis/client';
import { type Queue, createQueue } from '../lib/redis/queue';
import { type Topic, createTopic } from '../lib/redis/topic';

declare module 'fastify' {
  interface FastifyInstance {
    cache: Cache;
    queue: Queue;
    topic: Topic;
  }
}

/**
 * Wires the Redis cache, queue and topic over the one client, under the `residencia:cache|queue|topic`
 * namespaces. The queue and topic each open their own connection on demand (BRPOP and subscribe hold
 * a connection), so both are closed with the app.
 */
export default fp<{ config: Config; redis: RedisClient }>(
  async (app, { config, redis }) => {
    const queue = createQueue(redis, config.redis.queue, app.log);
    const topic = createTopic(redis, config.redis.topic);
    app.decorate('cache', createCache(redis, config.redis.cache));
    app.decorate('queue', queue);
    app.decorate('topic', topic);
    app.addHook('onClose', async () => {
      await Promise.allSettled([queue.close(), topic.close()]);
    });
  },
  { name: 'redis-infra', dependencies: ['db'] },
);
