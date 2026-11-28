import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import type { AuditAction, AuditLogPage, AuditLogQuery } from '@residencia/contracts';
import { and, count, desc, eq, gte, lte } from 'drizzle-orm';

import type { Executor } from '../../db';
import { auditLog, employee } from '../../db/schema';

export interface AuditEventInput {
  employeeId: string;
  action: AuditAction;
  targetType: string;
  targetId: string | null;
  metadata: Record<string, unknown>;
}

/**
 * Appends an immutable LGPD audit event inside the caller's `withCompany` transaction.
 * Callers must pass only whitelisted non-PII metadata (never CPFs, passwords, or access keys).
 */
export async function recordAuditEvent(
  tx: Executor,
  companyId: string,
  input: AuditEventInput,
): Promise<void> {
  await tx.insert(auditLog).values({
    id: randomUUID(),
    version: 0,
    companyId,
    employeeId: input.employeeId,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    metadata: input.metadata,
    createdAt: new Date(),
  });
}

export async function listAuditLogs(tx: Executor, query: AuditLogQuery): Promise<AuditLogPage> {
  if (query.from && query.to && new Date(query.from) > new Date(query.to)) {
    throw httpErrors.badRequest('Invalid date range: from must be before or equal to to');
  }

  const where = and(
    query.from ? gte(auditLog.createdAt, new Date(query.from)) : undefined,
    query.to ? lte(auditLog.createdAt, new Date(query.to)) : undefined,
    query.action ? eq(auditLog.action, query.action) : undefined,
    query.employeeId ? eq(auditLog.employeeId, query.employeeId) : undefined,
  );

  const [counted] = await tx.select({ value: count() }).from(auditLog).where(where);
  const total = counted?.value ?? 0;

  const rows = await tx
    .select({
      entry: auditLog,
      employeeName: employee.name,
    })
    .from(auditLog)
    .leftJoin(employee, eq(employee.id, auditLog.employeeId))
    .where(where)
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);

  return {
    data: rows.map((row) => ({
      id: row.entry.id,
      employeeId: row.entry.employeeId,
      employeeName: row.employeeName ?? null,
      action: row.entry.action,
      targetType: row.entry.targetType,
      targetId: row.entry.targetId,
      metadata: row.entry.metadata,
      createdAt: row.entry.createdAt.toISOString(),
    })),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize),
    },
  };
}
