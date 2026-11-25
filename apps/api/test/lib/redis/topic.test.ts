import { describe, expect, it, vi } from 'vitest';

import { loadConfig } from '../../../src/config';
import { createTopic } from '../../../src/lib/redis/topic';

const topicConfig = loadConfig({
  DATABASE_URL: 'postgresql://localhost/x',
  REDIS_URL: 'redis://localhost:6379',
  SESSION_SECRET: 'x'.repeat(32),
  REDIS_NAMESPACE: 'residencia:test',
}).redis.topic;

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function fakeRedis() {
  const listeners = new Map<string, (message: string) => void>();
  const subscribeCalls: string[] = [];
  const unsubscribeCalls: string[] = [];
  let pendingSubscribe: Promise<void> = Promise.resolve();
  let pendingUnsubscribe: Promise<void> = Promise.resolve();

  const subscriber = {
    isOpen: false,
    async connect() {
      this.isOpen = true;
    },
    async subscribe(channel: string, listener: (message: string) => void) {
      subscribeCalls.push(channel);
      await pendingSubscribe;
      listeners.set(channel, listener);
    },
    async unsubscribe(channel: string, listener?: (message: string) => void) {
      unsubscribeCalls.push(channel);
      await pendingUnsubscribe;
      if (!listener || listeners.get(channel) === listener) {
        listeners.delete(channel);
      }
    },
    async close() {
      this.isOpen = false;
      listeners.clear();
    },
  };

  const client = {
    duplicate() {
      return subscriber;
    },
    async publish(channel: string, payload: string) {
      listeners.get(channel)?.(payload);
      return 1;
    },
  };

  return {
    client,
    subscribeCalls,
    unsubscribeCalls,
    setSubscribeGate(gate: Promise<void>) {
      pendingSubscribe = gate;
    },
    setUnsubscribeGate(gate: Promise<void>) {
      pendingUnsubscribe = gate;
    },
  };
}

describe('createTopic concurrency', () => {
  it('keeps the Redis subscription alive when one concurrent subscriber unsubscribes mid-subscribe', async () => {
    const fake = fakeRedis();
    const topic = createTopic(fake.client as never, topicConfig);
    const gate = deferred();
    fake.setSubscribeGate(gate.promise);

    const receivedB: string[] = [];
    const listenerA = vi.fn();
    const listenerB = (message: string) => receivedB.push(message);

    const subA = topic.subscribe('room-1', listenerA);
    const subB = topic.subscribe('room-1', listenerB);
    const unsubA = topic.unsubscribe('room-1', listenerA);

    gate.resolve();
    await Promise.all([subA, subB, unsubA]);

    expect(fake.subscribeCalls).toHaveLength(1);
    expect(fake.unsubscribeCalls).toHaveLength(0);

    await topic.publish('room-1', { ok: true });
    expect(listenerA).not.toHaveBeenCalled();
    expect(receivedB).toEqual(['{"ok":true}']);

    await topic.close();
  });

  it('serializes unsubscribe behind an in-flight subscribe for a solo listener', async () => {
    const fake = fakeRedis();
    const topic = createTopic(fake.client as never, topicConfig);
    const gate = deferred();
    fake.setSubscribeGate(gate.promise);

    const order: string[] = [];
    const sub = topic.subscribe('room-2', () => {}).then(() => order.push('subscribe'));
    const unsub = topic.unsubscribe('room-2').then(() => order.push('unsubscribe'));

    gate.resolve();
    await Promise.all([sub, unsub]);

    expect(order).toEqual(['subscribe', 'unsubscribe']);
    expect(fake.subscribeCalls).toHaveLength(1);
    expect(fake.unsubscribeCalls).toHaveLength(1);

    await topic.close();
  });

  it('re-subscribes cleanly when a new listener arrives while unsubscribe is in flight', async () => {
    const fake = fakeRedis();
    const topic = createTopic(fake.client as never, topicConfig);

    const firstListener = vi.fn();
    await topic.subscribe('room-3', firstListener);

    const unsubGate = deferred();
    fake.setUnsubscribeGate(unsubGate.promise);
    const unsub = topic.unsubscribe('room-3', firstListener);

    const receivedSecond: string[] = [];
    const subSecond = topic.subscribe('room-3', (msg) => receivedSecond.push(msg));

    unsubGate.resolve();
    await Promise.all([unsub, subSecond]);

    await topic.publish('room-3', { seq: 2 });
    expect(receivedSecond).toEqual(['{"seq":2}']);

    await topic.close();
  });
});
