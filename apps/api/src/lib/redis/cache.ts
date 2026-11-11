import type { Config } from '../../config';
import type { RedisClient } from './client';

/** JSON values under `<prefix><name>::<key>` with a TTL per name; null and undefined are never stored. */
export function createCache(redis: RedisClient, config: Config['redis']['cache']) {
  const keyOf = (name: string, key: string) => `${config.prefix}${name}::${key}`;

  return {
    async cached<T>(
      name: string,
      key: string,
      load: () => Promise<T | null | undefined>,
      ttlSeconds = config.ttlSeconds[name] ?? config.defaultTtlSeconds,
    ): Promise<T | null | undefined> {
      const redisKey = keyOf(name, key);
      const hit = await redis.get(redisKey);
      if (hit !== null) {
        return JSON.parse(hit) as T;
      }
      const value = await load();
      if (value !== null && value !== undefined) {
        await redis.set(redisKey, JSON.stringify(value), {
          expiration: { type: 'EX', value: ttlSeconds },
        });
      }
      return value;
    },
    async evict(name: string, key: string) {
      await redis.del(keyOf(name, key));
    },
  };
}

export type Cache = ReturnType<typeof createCache>;
