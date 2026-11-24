import type { FastifyInstance } from 'fastify';

import type { Queue, QueueWorker } from './queue';

/**
 * Drains registered queue workers on an interval in this process, mirroring the attachment
 * maintenance scheduler. Each tick, every worker handles messages until its queue is empty (or it
 * reaches `maxPerTick`). Retry and dead-lettering live in the queue itself (see createQueue), so a
 * worker only has to throw to be retried. Safe with several instances: delivery is at most once and
 * each message is popped by exactly one of them.
 */
export interface WorkerRegistration {
  /** Handles one message, or returns false when the queue is empty. */
  drain(queue: Queue): Promise<boolean>;
  /** Cap on messages handled per tick, so one busy queue cannot starve the loop. */
  maxPerTick?: number;
}

/** Wraps a typed worker as a registration, erasing its payload type for the runner. */
export function registerWorker<T>(worker: QueueWorker<T>, maxPerTick?: number): WorkerRegistration {
  return { maxPerTick, drain: (queue) => queue.processNext(worker) };
}

const DEFAULT_MAX_PER_TICK = 100;

export function scheduleQueueWorkers(
  app: Pick<FastifyInstance, 'log' | 'addHook'> & { queue: Queue },
  registrations: WorkerRegistration[],
  intervalSeconds: number,
): void {
  if (intervalSeconds <= 0 || registrations.length === 0) {
    return;
  }
  let running = false;
  const runOnce = async () => {
    for (const registration of registrations) {
      const maxPerTick = registration.maxPerTick ?? DEFAULT_MAX_PER_TICK;
      for (let handled = 0; handled < maxPerTick; handled++) {
        if (!(await registration.drain(app.queue))) {
          break;
        }
      }
    }
  };
  const timer = setInterval(() => {
    if (running) {
      return;
    }
    running = true;
    runOnce()
      .catch((error: unknown) => {
        app.log.error({ err: error }, 'Queue worker tick failed');
      })
      .finally(() => {
        running = false;
      });
  }, intervalSeconds * 1000);
  timer.unref();
  app.addHook('onClose', async () => {
    clearInterval(timer);
  });
}
