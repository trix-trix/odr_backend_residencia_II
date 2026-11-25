import { and, asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import type { Database } from '../../db';
import { consumer, employee, notificationOutbox } from '../../db/schema';
import type { Mailer } from '../../mail/types';
import type { Queue, QueueWorker } from '../../lib/redis/queue';
import { registerWorker, scheduleQueueWorkers } from '../../lib/redis/worker-runner';

export const NOTIFICATION_QUEUE = 'notifications';

const NotificationJob = z.object({ outboxId: z.uuid(), companyId: z.uuid() });
type NotificationJob = z.infer<typeof NotificationJob>;

// The poller and worker serve every company at once, so they run as the connecting user, outside
// row-level security (see withCompany), and take nothing from a request.
interface DispatchDeps {
  db: Database;
  mailer: Mailer;
  log: FastifyInstance['log'];
  maxAttempts: number;
}

async function recipientEmail(
  db: Database,
  row: typeof notificationOutbox.$inferSelect,
): Promise<string | null> {
  if (!row.recipientId) {
    return null;
  }
  if (row.recipientKind === 'CONSUMER') {
    const [found] = await db
      .select({ email: consumer.email })
      .from(consumer)
      .where(and(eq(consumer.companyId, row.companyId), eq(consumer.id, row.recipientId)));
    return found?.email ?? null;
  }
  if (row.recipientKind === 'EMPLOYEE') {
    const [found] = await db
      .select({ email: employee.email })
      .from(employee)
      .where(and(eq(employee.companyId, row.companyId), eq(employee.id, row.recipientId)));
    return found?.email ?? null;
  }
  return null;
}

/**
 * Builds the worker that sends one outbox e-mail. A throw lets the queue retry and, after
 * `maxAttempts`, dead-letter the job; the row is marked FAILED on that last attempt so the state is
 * visible without reading the dead-letter list.
 */
export function createNotificationWorker(deps: DispatchDeps): QueueWorker<NotificationJob> {
  const { db, mailer, maxAttempts } = deps;
  return {
    queueName: NOTIFICATION_QUEUE,
    parse: (payload) => NotificationJob.parse(payload),
    async process(message) {
      const [row] = await db
        .select()
        .from(notificationOutbox)
        .where(
          and(
            eq(notificationOutbox.companyId, message.payload.companyId),
            eq(notificationOutbox.id, message.payload.outboxId),
          ),
        );
      // Already delivered, skipped, or gone: nothing to do (idempotent across retries and instances).
      if (!row || row.status === 'SENT' || row.status === 'SKIPPED') {
        return;
      }
      const email = await recipientEmail(db, row);
      if (!email) {
        await db
          .update(notificationOutbox)
          .set({ status: 'SKIPPED', version: row.version + 1 })
          .where(
            and(eq(notificationOutbox.id, row.id), eq(notificationOutbox.version, row.version)),
          );
        return;
      }
      try {
        await mailer.send({ to: email, subject: row.subject, text: row.body });
      } catch (error) {
        const reason = error instanceof Error ? error.constructor.name : typeof error;
        const exhausted = message.attempts + 1 >= maxAttempts;
        await db
          .update(notificationOutbox)
          .set({
            status: exhausted ? 'FAILED' : row.status,
            attempts: message.attempts + 1,
            lastError: reason.slice(0, 500),
            version: row.version + 1,
          })
          .where(
            and(eq(notificationOutbox.id, row.id), eq(notificationOutbox.version, row.version)),
          );
        // Rethrow so the queue retries (and dead-letters on the final attempt).
        throw error;
      }
      await db
        .update(notificationOutbox)
        .set({ status: 'SENT', sentAt: new Date(), version: row.version + 1 })
        .where(and(eq(notificationOutbox.id, row.id), eq(notificationOutbox.version, row.version)));
    },
  };
}

/**
 * Moves PENDING outbox rows onto the Redis queue. The PENDING → QUEUED transition is a conditional,
 * version-matched update, so two pollers (or two instances) never enqueue the same row twice.
 * Returns how many rows it queued.
 */
export async function pollOutbox(
  app: Pick<FastifyInstance, 'db' | 'log'> & { queue: Queue },
  batchSize: number,
): Promise<number> {
  const candidates = await app.db
    .select({
      id: notificationOutbox.id,
      companyId: notificationOutbox.companyId,
      version: notificationOutbox.version,
    })
    .from(notificationOutbox)
    .where(eq(notificationOutbox.status, 'PENDING'))
    .orderBy(asc(notificationOutbox.createdAt), asc(notificationOutbox.id))
    .limit(batchSize);
  let queued = 0;
  for (const candidate of candidates) {
    const nextVersion = candidate.version + 1;
    const claimed = await app.db
      .update(notificationOutbox)
      .set({ status: 'QUEUED', version: nextVersion })
      .where(
        and(
          eq(notificationOutbox.id, candidate.id),
          eq(notificationOutbox.version, candidate.version),
          eq(notificationOutbox.status, 'PENDING'),
        ),
      )
      .returning({ id: notificationOutbox.id });
    if (claimed.length > 0) {
      try {
        await app.queue.enqueue(NOTIFICATION_QUEUE, {
          outboxId: candidate.id,
          companyId: candidate.companyId,
        } satisfies NotificationJob);
      } catch (error) {
        try {
          await app.db
            .update(notificationOutbox)
            .set({ status: 'PENDING', version: nextVersion + 1 })
            .where(
              and(
                eq(notificationOutbox.id, candidate.id),
                eq(notificationOutbox.version, nextVersion),
                eq(notificationOutbox.status, 'QUEUED'),
              ),
            );
        } catch (revertError) {
          app.log.error(
            { err: revertError, outboxId: candidate.id },
            'Failed to revert outbox row after enqueue error',
          );
        }
        throw error;
      }
      queued++;
    }
  }
  return queued;
}

/**
 * Starts the outbox poller and the dispatch worker in this process. Both are no-ops when their
 * interval is 0, which is how tests run them by hand.
 */
export function scheduleNotificationDispatch(app: FastifyInstance): void {
  const worker = createNotificationWorker({
    db: app.db,
    mailer: app.mailer,
    log: app.log,
    maxAttempts: app.config.redis.queue.maxAttempts,
  });
  scheduleQueueWorkers(app, [registerWorker(worker)], app.config.redis.queue.workerIntervalSeconds);

  const intervalSeconds = app.config.notifications.dispatchIntervalSeconds;
  if (intervalSeconds <= 0) {
    return;
  }
  let running = false;
  const timer = setInterval(() => {
    if (running) {
      return;
    }
    running = true;
    pollOutbox(app, app.config.notifications.dispatchBatchSize)
      .catch((error: unknown) => {
        app.log.error({ err: error }, 'Notification outbox poll failed');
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
