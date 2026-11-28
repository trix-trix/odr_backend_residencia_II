import { randomUUID } from 'node:crypto';

import type { SlaStatus, TicketStatus } from '@residencia/contracts';
import { and, eq, isNull, lt, notInArray, sql } from 'drizzle-orm';

import { type Database, withCompany } from '../../db';
import { ticket, ticketEvent } from '../../db/schema';
import { enqueueNotification } from '../notifications/outbox';

/** Default SLA windows in calendar days (Consumidor.gov.br standard). */
export const DEFAULT_FIRST_RESPONSE_DAYS = 10;
export const DEFAULT_CONSUMER_REPLY_DAYS = 10;

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

export function addCalendarDays(from: Date, days: number): Date {
  return new Date(from.getTime() + days * MS_PER_DAY);
}

export interface SlaTicketSnapshot {
  status: TicketStatus;
  firstResponseDueAt: Date;
  firstRespondedAt: Date | null;
}

/**
 * Computes the current first-response SLA indicator dynamically from timestamps and status.
 */
export function computeSlaStatus(ticketRow: SlaTicketSnapshot, now = new Date()): SlaStatus {
  if (
    ticketRow.firstRespondedAt !== null ||
    ticketRow.status === 'RESOLVED' ||
    ticketRow.status === 'CLOSED'
  ) {
    return 'MET';
  }
  const remainingMs = ticketRow.firstResponseDueAt.getTime() - now.getTime();
  if (remainingMs < 0) return 'OVERDUE';
  if (remainingMs <= MS_PER_DAY) return 'DUE_TODAY';
  return 'ON_TRACK';
}

/**
 * Idempotent sweep across all companies for overdue tickets without a first response.
 * Marks `slaBreachedAt`, appends a `SYSTEM` `STATUS_CHANGED` event, and notifies the assignee
 * at most once per ticket.
 */
export async function checkOverdueTicketSlas(db: Database, now = new Date()): Promise<number> {
  const overdue = await db
    .select({
      id: ticket.id,
      companyId: ticket.companyId,
      assigneeId: ticket.assigneeId,
    })
    .from(ticket)
    .where(
      and(
        isNull(ticket.firstRespondedAt),
        isNull(ticket.slaBreachedAt),
        notInArray(ticket.status, ['RESOLVED', 'CLOSED']),
        lt(ticket.firstResponseDueAt, now),
      ),
    )
    .limit(100);

  let breachedCount = 0;

  for (const row of overdue) {
    const marked = await withCompany(db, row.companyId, async (tx) => {
      const updated = await tx
        .update(ticket)
        .set({
          slaBreachedAt: now,
          version: sql`${ticket.version} + 1`,
          updatedAt: now,
        })
        .where(
          and(
            eq(ticket.id, row.id),
            isNull(ticket.slaBreachedAt),
            isNull(ticket.firstRespondedAt),
          ),
        )
        .returning({ id: ticket.id });

      if (updated.length === 0) return false;

      await tx.insert(ticketEvent).values({
        id: randomUUID(),
        version: 0,
        companyId: row.companyId,
        ticketId: row.id,
        kind: 'STATUS_CHANGED',
        actorKind: 'SYSTEM',
        actorId: null,
        note: 'Prazo de primeira resposta (SLA) excedido.',
        occurredAt: now,
      });

      if (row.assigneeId) {
        await enqueueNotification(tx, row.companyId, now, {
          recipient: { kind: 'EMPLOYEE', id: row.assigneeId },
          ticketId: row.id,
          type: 'STATUS_CHANGED',
          content: 'O prazo de primeira resposta de um chamado atribuído a você venceu.',
          subject: 'Prazo de SLA excedido',
        });
      }

      return true;
    });

    if (marked) breachedCount += 1;
  }

  return breachedCount;
}
