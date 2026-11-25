import type { Config } from '../../config';
import type { RedisClient } from './client';

type Listener = (message: string) => void;

interface ChannelState {
  listeners: Set<Listener>;
  subscribed: boolean;
  pending: number;
  chain: Promise<void>;
  forward: Listener;
}

/**
 * Redis pub/sub on `<prefix><name>`. Messages are raw JSON with no envelope and are not stored:
 * a subscriber that is not connected when one is published never sees it.
 */
export function createTopic(redis: RedisClient, config: Config['redis']['topic']) {
  const channel = (name: string) => `${config.prefix}${name}`;

  // A connection in subscriber mode accepts no other commands, so it is a duplicate.
  let subscriber: RedisClient | undefined;
  let generation = 0;
  const channels = new Map<string, ChannelState>();

  async function connected() {
    subscriber ??= redis.duplicate();
    if (!subscriber.isOpen) {
      await subscriber.connect();
    }
    return subscriber;
  }

  function stateFor(ch: string): ChannelState {
    let state = channels.get(ch);
    if (!state) {
      const listeners = new Set<Listener>();
      state = {
        listeners,
        subscribed: false,
        pending: 0,
        chain: Promise.resolve(),
        forward: (message: string) => {
          for (const listener of [...listeners]) {
            listener(message);
          }
        },
      };
      channels.set(ch, state);
    }
    return state;
  }

  function pruneIfIdle(ch: string, state: ChannelState, opGeneration: number) {
    if (
      opGeneration === generation &&
      state.pending === 0 &&
      state.listeners.size === 0 &&
      !state.subscribed
    ) {
      channels.delete(ch);
    }
  }

  return {
    async publish(name: string, payload: unknown) {
      await redis.publish(channel(name), JSON.stringify(payload));
    },
    async subscribe(name: string, listener: Listener) {
      const ch = channel(name);
      const state = stateFor(ch);
      const opGeneration = generation;
      state.pending += 1;
      const run = state.chain.then(async () => {
        try {
          if (opGeneration !== generation) return;
          state.listeners.add(listener);
          if (!state.subscribed) {
            const sub = await connected();
            if (opGeneration !== generation) return;
            await sub.subscribe(ch, state.forward);
            state.subscribed = true;
          }
        } catch (error) {
          state.listeners.delete(listener);
          throw error;
        } finally {
          state.pending -= 1;
          pruneIfIdle(ch, state, opGeneration);
        }
      });
      state.chain = run.catch(() => undefined);
      await run;
    },
    async unsubscribe(name: string, listener?: Listener) {
      const ch = channel(name);
      const state = channels.get(ch);
      if (!state) return;
      const opGeneration = generation;
      state.pending += 1;
      const run = state.chain.then(async () => {
        try {
          if (listener) {
            state.listeners.delete(listener);
          } else {
            state.listeners.clear();
          }
          if (state.listeners.size === 0 && state.subscribed) {
            if (opGeneration === generation && subscriber?.isOpen) {
              await subscriber.unsubscribe(ch, state.forward);
            }
            state.subscribed = false;
          }
        } finally {
          state.pending -= 1;
          pruneIfIdle(ch, state, opGeneration);
        }
      });
      state.chain = run.catch(() => undefined);
      await run;
    },
    async close() {
      generation += 1;
      channels.clear();
      const sub = subscriber;
      subscriber = undefined;
      if (sub?.isOpen) {
        await sub.close();
      }
    },
  };
}

export type Topic = ReturnType<typeof createTopic>;
