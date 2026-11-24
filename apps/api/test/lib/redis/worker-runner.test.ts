import { afterEach, describe, expect, it, vi } from 'vitest';

import type { QueueWorker } from '../../../src/lib/redis/queue';
import { registerWorker, scheduleQueueWorkers } from '../../../src/lib/redis/worker-runner';

const worker: QueueWorker<unknown> = {
  queueName: 'jobs',
  parse: (payload) => payload,
  process: () => Promise.resolve(),
};

describe('queue worker runner', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('drain delegates to the queue for exactly its worker', async () => {
    const processNext = vi.fn().mockResolvedValue(false);
    await registerWorker(worker).drain({ processNext } as never);
    expect(processNext).toHaveBeenCalledWith(worker);
  });

  it('does nothing when the interval is zero', () => {
    const addHook = vi.fn();
    scheduleQueueWorkers(
      { log: { error: vi.fn() }, addHook, queue: {} } as never,
      [registerWorker(worker)],
      0,
    );
    expect(addHook).not.toHaveBeenCalled();
  });

  it('drains each queue until empty on a tick, then stops on close', async () => {
    vi.useFakeTimers();
    let remaining = 3;
    const processNext = vi.fn(() => Promise.resolve(remaining-- > 0));
    let onClose: (() => Promise<void>) | undefined;
    const app = {
      log: { error: vi.fn() },
      addHook: (_name: string, fn: () => Promise<void>) => (onClose = fn),
      queue: { processNext },
    };
    scheduleQueueWorkers(app as never, [registerWorker(worker)], 1);
    await vi.advanceTimersByTimeAsync(1000);
    // Three messages handled, then one empty poll that ends the tick.
    expect(processNext).toHaveBeenCalledTimes(4);
    await onClose?.();
  });
});
