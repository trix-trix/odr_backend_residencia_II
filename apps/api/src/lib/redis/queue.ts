import { randomUUID } from 'node:crypto';

import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';

import type { Config } from '../../config';
import type { RedisClient } from './client';

export interface QueueMessage<T = unknown> {
  id: string;
  queueName: string;
  payload: T;
  createdAt: string;
  attempts: number;
  lastError: string | null;
}

const Envelope = z.object({
  id: z.string(),
  queueName: z.string(),
  payload: z.unknown(),
  createdAt: z.string(),
  attempts: z.number().int().nonnegative(),
  lastError: z.string().nullable(),
});

export interface QueueWorker<T> {
  queueName: string;
  /** Validates the payload; a throw sends the message straight to the dead-letter list. */
  parse(payload: unknown): T;
  process(message: QueueMessage<T>): Promise<void>;
}

type QueueConfig = Config['redis']['queue'];

/**
 * FIFO queues over Redis lists: LPUSH in, RPOP out. Delivery is at most once, since a message is
 * removed before it is processed, and a failed one is retried at once, without backoff.
 */
export function createQueue(redis: RedisClient, config: QueueConfig, log: FastifyBaseLogger) {
  const key = (name: string) => `${config.prefix}${name}`;
  const dlqKey = (name: string) => `${key(name)}${config.dlqSuffix}`;

  // BRPOP holds its connection until it returns, so it gets one of its own.
  let blocker: RedisClient | undefined;

  function decode(name: string, raw: string | null | undefined): QueueMessage | null {
    if (!raw?.trim()) {
      return null;
    }
    try {
      return Envelope.parse(JSON.parse(raw));
    } catch {
      // The payload is not logged: it may hold personal data.
      log.error({ queue: name }, 'Dropped a malformed queue entry');
      return null;
    }
  }

  const encode = (message: QueueMessage) => JSON.stringify(message);

  async function enqueue<T>(name: string, payload: T): Promise<QueueMessage<T>> {
    const message: QueueMessage<T> = {
      id: randomUUID(),
      queueName: name,
      payload,
      createdAt: new Date().toISOString(),
      attempts: 0,
      lastError: null,
    };
    await redis.lPush(key(name), encode(message));
    return message;
  }

  const push = (name: string, message: QueueMessage) => redis.lPush(key(name), encode(message));

  const dequeue = async (name: string) => decode(name, await redis.rPop(key(name)));

  async function blockingDequeue(name: string, timeoutSeconds: number) {
    blocker ??= redis.duplicate();
    if (!blocker.isOpen) {
      await blocker.connect();
    }
    const popped = await blocker.brPop(key(name), timeoutSeconds);
    return decode(name, popped?.element);
  }

  async function sendToDeadLetter(message: QueueMessage) {
    await redis.lPush(
      dlqKey(message.queueName),
      encode({ ...message, attempts: message.attempts + 1 }),
    );
  }

  async function requeueFromDlq(name: string): Promise<boolean> {
    const message = decode(name, await redis.rPop(dlqKey(name)));
    if (!message) {
      return false;
    }
    await push(name, message);
    return true;
  }

  /** Handles one message; false when the queue was empty. */
  async function processNext<T>(worker: QueueWorker<T>): Promise<boolean> {
    const message = await dequeue(worker.queueName);
    if (!message) {
      return false;
    }
    let payload: T;
    try {
      payload = worker.parse(message.payload);
    } catch {
      log.warn({ queue: worker.queueName }, 'Queue payload failed validation');
      await sendToDeadLetter(message);
      return true;
    }
    try {
      await worker.process({ ...message, payload });
    } catch (error) {
      const reason = error instanceof Error ? error.constructor.name : typeof error;
      log.warn({ queue: worker.queueName, reason }, 'Queue worker failed');
      if (message.attempts + 1 >= config.maxAttempts) {
        await sendToDeadLetter(message);
      } else {
        await push(worker.queueName, {
          ...message,
          attempts: message.attempts + 1,
          lastError: reason,
        });
      }
    }
    return true;
  }

  return {
    enqueue,
    dequeue,
    blockingDequeue,
    sendToDeadLetter,
    requeueFromDlq,
    processNext,
    size: (name: string) => redis.lLen(key(name)),
    dlqSize: (name: string) => redis.lLen(dlqKey(name)),
    clear: async (name: string) => {
      await redis.del(key(name));
    },
    clearDlq: async (name: string) => {
      await redis.del(dlqKey(name));
    },
    async close() {
      if (blocker?.isOpen) {
        await blocker.close();
      }
    },
  };
}

export type Queue = ReturnType<typeof createQueue>;
