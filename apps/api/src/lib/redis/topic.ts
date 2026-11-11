import type { Config } from '../../config';
import type { RedisClient } from './client';

type Listener = (message: string) => void;

/**
 * Redis pub/sub on `<prefix><name>`. Messages are raw JSON with no envelope and are not stored:
 * a subscriber that is not connected when one is published never sees it.
 */
export function createTopic(redis: RedisClient, config: Config['redis']['topic']) {
  const channel = (name: string) => `${config.prefix}${name}`;

  // A connection in subscriber mode accepts no other commands, so it is a duplicate.
  let subscriber: RedisClient | undefined;

  async function connected() {
    subscriber ??= redis.duplicate();
    if (!subscriber.isOpen) {
      await subscriber.connect();
    }
    return subscriber;
  }

  return {
    async publish(name: string, payload: unknown) {
      await redis.publish(channel(name), JSON.stringify(payload));
    },
    async subscribe(name: string, listener: Listener) {
      await (await connected()).subscribe(channel(name), listener);
    },
    async unsubscribe(name: string, listener?: Listener) {
      if (subscriber?.isOpen) {
        await subscriber.unsubscribe(channel(name), listener);
      }
    },
    async close() {
      if (subscriber?.isOpen) {
        await subscriber.close();
      }
    },
  };
}

export type Topic = ReturnType<typeof createTopic>;
