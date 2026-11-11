// Planned: the API has no audit routes yet.
import { z } from 'zod';

import { DateRangeQuery, PageQuery, pageOf } from './common';

export const OriginalAccessDenialReason = z.enum([
  'ROLE_NOT_AUTHORIZED',
  'MISSING_REASON',
  'BLOCKED',
]);
export type OriginalAccessDenialReason = z.infer<typeof OriginalAccessDenialReason>;

/** One attempt to read a report's original text. Never carries the text itself. */
export const OriginalAccessAuditEntry = z.object({
  id: z.uuid(),
  reportId: z.uuid(),
  ticketId: z.uuid(),
  employeeId: z.uuid(),
  employeeName: z.string().nullable(),
  reason: z.string().nullable(),
  allowed: z.boolean(),
  denialReason: OriginalAccessDenialReason.nullable(),
  createdAt: z.iso.datetime(),
});
export type OriginalAccessAuditEntry = z.infer<typeof OriginalAccessAuditEntry>;

export const OriginalAccessAuditQuery = PageQuery.extend(DateRangeQuery.shape).extend({
  ticketId: z.uuid().optional(),
  employeeId: z.uuid().optional(),
  allowed: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});
export type OriginalAccessAuditQuery = z.infer<typeof OriginalAccessAuditQuery>;

export const OriginalAccessAuditPage = pageOf(OriginalAccessAuditEntry);
export type OriginalAccessAuditPage = z.infer<typeof OriginalAccessAuditPage>;

/**
 * One change to the installation's configuration. Secrets appear only as a
 * reference, never as a value.
 */
export const ConfigAuditEntry = z.object({
  id: z.uuid(),
  employeeId: z.uuid(),
  employeeName: z.string().nullable(),
  oldValue: z.record(z.string(), z.unknown()),
  newValue: z.record(z.string(), z.unknown()),
  createdAt: z.iso.datetime(),
});
export type ConfigAuditEntry = z.infer<typeof ConfigAuditEntry>;

export const ConfigAuditQuery = PageQuery.extend(DateRangeQuery.shape);
export type ConfigAuditQuery = z.infer<typeof ConfigAuditQuery>;

export const ConfigAuditPage = pageOf(ConfigAuditEntry);
export type ConfigAuditPage = z.infer<typeof ConfigAuditPage>;
