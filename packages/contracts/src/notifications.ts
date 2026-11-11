// Served today: list, unread count, mark one read and mark all read.
import { z } from 'zod';

import { PageQuery, pageOf } from './common';

export const NotificationType = z.enum([
  'STATUS_CHANGED',
  'MEDIATION_STARTED',
  'AGREEMENT_PENDING',
  'NEW_MESSAGE',
  'MISSING_TOP_LEVEL_ALERT',
  'EMAIL_DELIVERY_FAILED',
]);
export type NotificationType = z.infer<typeof NotificationType>;

/** The text carries no sensitive data; the client opens the ticket to read details. */
export const NotificationResponse = z.object({
  id: z.uuid(),
  type: NotificationType,
  ticketId: z.uuid().nullable(),
  content: z.string().max(500),
  readAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type NotificationResponse = z.infer<typeof NotificationResponse>;

/** The query string arrives as text, so `'false'` must not become `true`. */
export const NotificationQuery = PageQuery.extend({
  unread: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});
export type NotificationQuery = z.infer<typeof NotificationQuery>;

export const NotificationPage = pageOf(NotificationResponse);
export type NotificationPage = z.infer<typeof NotificationPage>;

export const UnreadCountResponse = z.object({
  count: z.number().int().min(0),
});
export type UnreadCountResponse = z.infer<typeof UnreadCountResponse>;
