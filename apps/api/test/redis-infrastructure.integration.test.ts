import { createClient } from 'redis';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { loadConfig } from '../src/config';
import { createCache } from '../src/lib/redis/cache';
import { type QueueMessage, createQueue } from '../src/lib/redis/queue';
import { createTopic } from '../src/lib/redis/topic';
import { TEST_REDIS_NAMESPACE, TEST_REDIS_URL } from './support/environment';

const config = loadConfig({
  DATABASE_URL: 'postgresql://localhost/x',
  REDIS_URL: TEST_REDIS_URL,
  SESSION_SECRET: 'x'.repeat(32),
  REDIS_NAMESPACE: TEST_REDIS_NAMESPACE,
}).redis;

const Job = z.object({ n: z.number() });
type Job = z.infer<typeof Job>;

describe('redis queue, topic and cache', () => {
  const redis = createClient({ url: TEST_REDIS_URL });
  const log = { error: vi.fn(), warn: vi.fn(), info: vi.fn() };
  const queue = createQueue(redis, config.queue, log as never);
  const topic = createTopic(redis, config.topic);
  const cache = createCache(redis, config.cache);

  beforeAll(async () => {
    await redis.connect();
  });

  beforeEach(async () => {
    log.error.mockClear();
    log.warn.mockClear();
    await queue.clear('jobs');
    await queue.clearDlq('jobs');
  });

  afterAll(async () => {
    await queue.clear('jobs');
    await queue.clearDlq('jobs');
    await queue.close();
    await topic.close();
    await redis.quit();
  });

  const worker = (process: (message: QueueMessage<Job>) => Promise<void>) => ({
    queueName: 'jobs',
    parse: (payload: unknown) => Job.parse(payload),
    process,
  });

  describe('queue', () => {
    it('is first in, first out, and null when empty', async () => {
      const first = await queue.enqueue('jobs', { n: 1 });
      await queue.enqueue('jobs', { n: 2 });
      expect(await queue.size('jobs')).toBe(2);

      expect(await queue.dequeue('jobs')).toMatchObject({
        id: first.id,
        queueName: 'jobs',
        payload: { n: 1 },
        attempts: 0,
        lastError: null,
      });
      expect(await queue.dequeue('jobs')).toMatchObject({ payload: { n: 2 } });
      expect(await queue.dequeue('jobs')).toBeNull();
    });

    it('blocks for a message, and gives up after the timeout', async () => {
      const waiting = queue.blockingDequeue('jobs', 2);
      await new Promise((resolve) => setTimeout(resolve, 200));
      await queue.enqueue('jobs', { n: 7 });
      expect(await waiting).toMatchObject({ payload: { n: 7 } });
      expect(await queue.blockingDequeue('jobs', 1)).toBeNull();
    });

    it('drops a malformed entry with an error log that names no payload', async () => {
      await redis.lPush(`${config.queue.prefix}jobs`, 'not json {secret}');
      expect(await queue.dequeue('jobs')).toBeNull();
      expect(log.error).toHaveBeenCalledOnce();
      expect(JSON.stringify(log.error.mock.calls)).not.toContain('secret');
      expect(await queue.size('jobs')).toBe(0);
    });

    it('handles a message and reports an empty queue', async () => {
      await queue.enqueue('jobs', { n: 3 });
      const seen: number[] = [];
      const handle = worker((message) => {
        seen.push(message.payload.n);
        return Promise.resolve();
      });
      expect(await queue.processNext(handle)).toBe(true);
      expect(await queue.processNext(handle)).toBe(false);
      expect(seen).toStrictEqual([3]);
    });

    it('retries a failure with the attempt counted, then dead-letters it', async () => {
      await queue.enqueue('jobs', { n: 1 });
      const failing = worker(() => Promise.reject(new TypeError('private detail')));

      expect(await queue.processNext(failing)).toBe(true);
      expect(await queue.size('jobs')).toBe(1);
      expect(await queue.dlqSize('jobs')).toBe(0);
      expect(await queue.processNext(failing)).toBe(true);
      expect(await queue.dlqSize('jobs')).toBe(0);
      expect(await queue.processNext(failing)).toBe(true);

      expect(await queue.size('jobs')).toBe(0);
      expect(await queue.dlqSize('jobs')).toBe(1);
      const dead = JSON.parse((await redis.rPop(`${config.queue.prefix}jobs:dlq`)) ?? '{}') as {
        attempts: number;
        lastError: string;
      };
      expect(dead).toMatchObject({ attempts: 3, lastError: 'TypeError' });
      expect(JSON.stringify(log.warn.mock.calls)).not.toContain('private detail');
    });

    it('dead-letters a payload that fails its schema without running the worker', async () => {
      await queue.enqueue('jobs', { n: 'not a number' });
      const process = vi.fn(() => Promise.resolve());
      expect(await queue.processNext(worker(process))).toBe(true);
      expect(process).not.toHaveBeenCalled();
      expect(await queue.dlqSize('jobs')).toBe(1);
    });

    it('moves a dead letter back, and clears either list', async () => {
      await queue.enqueue('jobs', { n: 1 });
      const message = await queue.dequeue('jobs');
      await queue.sendToDeadLetter(message!);
      expect(await queue.requeueFromDlq('jobs')).toBe(true);
      expect(await queue.requeueFromDlq('jobs')).toBe(false);
      expect(await queue.dequeue('jobs')).toMatchObject({ payload: { n: 1 }, attempts: 1 });

      await queue.enqueue('jobs', { n: 2 });
      await queue.sendToDeadLetter((await queue.dequeue('jobs'))!);
      await queue.enqueue('jobs', { n: 3 });
      await queue.clear('jobs');
      await queue.clearDlq('jobs');
      expect([await queue.size('jobs'), await queue.dlqSize('jobs')]).toStrictEqual([0, 0]);
    });
  });

  describe('topic', () => {
    it('delivers published JSON to a subscriber, and stops after unsubscribing', async () => {
      const received: string[] = [];
      let delivered!: () => void;
      const first = new Promise<void>((resolve) => (delivered = resolve));
      const listener = (message: string) => {
        received.push(message);
        delivered();
      };
      await topic.subscribe('events', listener);
      await topic.publish('events', { hello: 'x' });
      await first;
      expect(received).toStrictEqual(['{"hello":"x"}']);

      await topic.unsubscribe('events', listener);
      await topic.publish('events', { hello: 'again' });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(received).toHaveLength(1);
    });
  });

  describe('cache', () => {
    const key = `${config.cache.prefix}things::a`;

    beforeEach(async () => {
      await cache.evict('things', 'a');
      await cache.evict('things', 'nothing');
    });

    it('loads once, serves hits, and sets a TTL', async () => {
      const load = vi.fn(() => Promise.resolve({ v: 1 }));
      expect(await cache.cached('things', 'a', load)).toStrictEqual({ v: 1 });
      expect(await cache.cached('things', 'a', load)).toStrictEqual({ v: 1 });
      expect(load).toHaveBeenCalledOnce();
      expect(await redis.ttl(key)).toBeGreaterThan(0);
      expect(await redis.ttl(key)).toBeLessThanOrEqual(config.cache.defaultTtlSeconds);
    });

    it('uses the explicit and the per-name TTL', async () => {
      await cache.cached('things', 'a', () => Promise.resolve(1), 100);
      expect(await redis.ttl(key)).toBeLessThanOrEqual(100);
      await cache.cached('roles', 'a', () => Promise.resolve(1));
      expect(await redis.ttl(`${config.cache.prefix}roles::a`)).toBeGreaterThan(3600);
      await cache.evict('roles', 'a');
    });

    it('never stores null or undefined', async () => {
      expect(await cache.cached('things', 'nothing', () => Promise.resolve(null))).toBeNull();
      expect(await redis.exists(`${config.cache.prefix}things::nothing`)).toBe(0);
    });

    it('evicts', async () => {
      await cache.cached('things', 'a', () => Promise.resolve(1));
      await cache.evict('things', 'a');
      expect(await redis.exists(key)).toBe(0);
    });
  });
});
