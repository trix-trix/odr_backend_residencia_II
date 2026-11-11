import { httpErrors } from '@fastify/sensible';
import {
  IdParam,
  NotificationPage,
  NotificationQuery,
  NotificationResponse,
  UnreadCountResponse,
} from '@residencia/contracts';
import { and, count, desc, eq, isNull, isNotNull, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { withCompany } from '../../db';
import { notification } from '../../db/schema';
import { type Account } from '../auth/account';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';

const recipient = (account: Account) =>
  account.kind === 'CONSUMER'
    ? eq(notification.consumerId, account.id)
    : eq(notification.employeeId, account.id);
const response = (row: typeof notification.$inferSelect) => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
  readAt: row.readAt?.toISOString() ?? null,
});

export const notificationRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/api/notifications',
    { schema: { querystring: NotificationQuery, response: { 200: NotificationPage } } },
    async (request) =>
      withCompany(app.db, companyOf(request).id, async (tx) => {
        const q = request.query;
        const where = and(
          recipient(accountOf(request)),
          q.unread === undefined
            ? undefined
            : q.unread
              ? isNull(notification.readAt)
              : isNotNull(notification.readAt),
        );
        const [total] = await tx.select({ value: count() }).from(notification).where(where);
        const rows = await tx
          .select()
          .from(notification)
          .where(where)
          .orderBy(desc(notification.createdAt), desc(notification.id))
          .limit(q.pageSize)
          .offset((q.page - 1) * q.pageSize);
        return {
          data: rows.map(response),
          pagination: {
            page: q.page,
            pageSize: q.pageSize,
            total: total?.value ?? 0,
            totalPages: Math.ceil((total?.value ?? 0) / q.pageSize),
          },
        };
      }),
  );
  app.get(
    '/api/notifications/unread-count',
    { schema: { response: { 200: UnreadCountResponse } } },
    async (request) =>
      withCompany(app.db, companyOf(request).id, async (tx) => {
        const [result] = await tx
          .select({ count: count() })
          .from(notification)
          .where(and(recipient(accountOf(request)), isNull(notification.readAt)));
        return result ?? { count: 0 };
      }),
  );
  app.post(
    '/api/notifications/:id/read',
    { schema: { params: IdParam, response: { 200: NotificationResponse } } },
    async (request) =>
      withCompany(app.db, companyOf(request).id, async (tx) => {
        const where = and(recipient(accountOf(request)), eq(notification.id, request.params.id));
        const [row] = await tx.select().from(notification).where(where).for('update');
        if (!row) throw httpErrors.notFound('Notification not found');
        if (row.readAt) return response(row);
        const [updated] = await tx
          .update(notification)
          .set({ readAt: new Date(), version: row.version + 1 })
          .where(and(where, eq(notification.version, row.version)))
          .returning();
        if (!updated) throw httpErrors.conflict('Notification changed');
        return response(updated);
      }),
  );
  app.post(
    '/api/notifications/read-all',
    { schema: { response: { 204: z.null() } } },
    async (request, reply) => {
      await withCompany(app.db, companyOf(request).id, (tx) =>
        tx
          .update(notification)
          .set({ readAt: new Date(), version: sql`${notification.version} + 1` })
          .where(and(recipient(accountOf(request)), isNull(notification.readAt))),
      );
      return reply.code(204).send(null);
    },
  );
};
