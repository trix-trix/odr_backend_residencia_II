import { createHash } from 'node:crypto';

import { and, eq, isNull, lt } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { attachment } from '../../db/schema';

// Maintenance serves every company at once, so it runs as the connecting user, outside
// row-level security (see withCompany). It takes nothing from a request.
type Deps = Pick<FastifyInstance, 'db' | 'storage' | 'log'>;

/** Deletes reservations whose upload URL expired, and whatever was uploaded for them. */
export async function sweepExpiredUploads({ db, storage }: Deps, now = new Date()) {
  const expired = await db
    .select({ id: attachment.id, storageKey: attachment.storageKey })
    .from(attachment)
    .where(and(eq(attachment.status, 'PENDING'), lt(attachment.uploadExpiresAt, now)))
    .limit(100);
  for (const file of expired) {
    await storage.remove(file.storageKey);
    await db
      .delete(attachment)
      .where(and(eq(attachment.id, file.id), eq(attachment.status, 'PENDING')));
  }
  return expired.length;
}

/**
 * Hashes confirmed files once, reading them back from storage: the API never
 * held the bytes, and a client-supplied hash would prove nothing.
 */
export async function hashUploadedFiles({ db, storage }: Deps, limit = 20) {
  const unhashed = await db
    .select({ id: attachment.id, storageKey: attachment.storageKey })
    .from(attachment)
    .where(and(eq(attachment.status, 'READY'), isNull(attachment.sha256)))
    .limit(limit);
  for (const file of unhashed) {
    const digest = createHash('sha256');
    for await (const chunk of await storage.read(file.storageKey)) {
      digest.update(chunk as Buffer);
    }
    await db
      .update(attachment)
      .set({ sha256: digest.digest('hex') })
      .where(and(eq(attachment.id, file.id), isNull(attachment.sha256)));
  }
  return unhashed.length;
}

/** Runs both on an interval in this process. Safe with several instances: each step is idempotent. */
export function scheduleMaintenance(app: FastifyInstance, intervalSeconds: number) {
  if (intervalSeconds <= 0) {
    return;
  }
  let running = false;
  const timer = setInterval(() => {
    if (running) {
      return;
    }
    running = true;
    Promise.all([sweepExpiredUploads(app), hashUploadedFiles(app)])
      .catch((error: unknown) => {
        app.log.error({ err: error }, 'Attachment maintenance failed');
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
