import { randomUUID } from 'node:crypto';

import { and, eq, lt, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';

import { type Database, type Executor, withCompany } from '../../db';
import { type Mediation, conversation, mediation, ticket, ticketEvent } from '../../db/schema';
import { enqueueNotification } from '../notifications/outbox';

/**
 * Ends a forwarded mediation nobody took up before its response deadline: it becomes
 * DEADLINE_EXPIRED, its conversation closes, and a chamado still in mediation returns to
 * IN_SERVICE with a system NO_AGREEMENT_RECORDED entry. The consumer and the assignee are told.
 * Returns false when the row moved on meanwhile (taken, refused, already expired).
 */
export async function expireMediation(tx: Executor, row: Mediation, now: Date): Promise<boolean> {
  const ended = await tx
    .update(mediation)
    .set({ status: 'DEADLINE_EXPIRED', closedAt: now, version: row.version + 1, updatedAt: now })
    .where(
      and(
        eq(mediation.id, row.id),
        eq(mediation.version, row.version),
        eq(mediation.status, 'FORWARDED'),
      ),
    )
    .returning({ id: mediation.id });
  if (ended.length === 0) return false;
  await tx
    .update(conversation)
    .set({ closedAt: now })
    .where(
      and(
        eq(conversation.ticketId, row.ticketId),
        eq(conversation.type, 'MEDIATION'),
        sql`${conversation.closedAt} IS NULL`,
      ),
    );
  const [current] = await tx
    .update(ticket)
    .set({
      status: sql`CASE WHEN ${ticket.status} = 'IN_MEDIATION' THEN 'IN_SERVICE' ELSE ${ticket.status} END`,
      version: sql`${ticket.version} + 1`,
      updatedAt: now,
    })
    .where(eq(ticket.id, row.ticketId))
    .returning({ consumerId: ticket.consumerId, assigneeId: ticket.assigneeId });
  await tx.insert(ticketEvent).values({
    id: randomUUID(),
    version: 0,
    companyId: row.companyId,
    ticketId: row.ticketId,
    kind: 'NO_AGREEMENT_RECORDED',
    actorKind: 'SYSTEM',
    actorId: null,
    note: 'Prazo de resposta da mediação expirou sem que um mediador a assumisse.',
    occurredAt: now,
  });
  if (current) {
    await enqueueNotification(tx, row.companyId, now, {
      recipient: { kind: 'CONSUMER', id: current.consumerId },
      ticketId: row.ticketId,
      type: 'STATUS_CHANGED',
      content: 'O prazo da mediação do seu chamado expirou. O atendimento continua.',
    });
    if (current.assigneeId) {
      await enqueueNotification(tx, row.companyId, now, {
        recipient: { kind: 'EMPLOYEE', id: current.assigneeId },
        ticketId: row.ticketId,
        type: 'STATUS_CHANGED',
        content: 'Uma mediação de chamado atribuído a você expirou sem mediador.',
      });
    }
  }
  return true;
}

/** Idempotent sweep across companies of forwarded mediations past their response deadline. */
export async function expireOverdueMediations(db: Database, now = new Date()): Promise<number> {
  const overdue = await db
    .select()
    .from(mediation)
    .where(and(eq(mediation.status, 'FORWARDED'), lt(mediation.responseDeadlineAt, now)))
    .limit(100);
  let expired = 0;
  for (const row of overdue) {
    if (await withCompany(db, row.companyId, (tx) => expireMediation(tx, row, now))) expired += 1;
  }
  return expired;
}

/** Runs the sweep on an interval in this process; 0 turns it off. Safe with several instances. */
export function scheduleMediationDeadlines(app: FastifyInstance, intervalSeconds: number) {
  if (intervalSeconds <= 0) return;
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    expireOverdueMediations(app.db)
      .catch((error: unknown) => app.log.error({ err: error }, 'Mediation deadline sweep failed'))
      .finally(() => {
        running = false;
      });
  }, intervalSeconds * 1000);
  timer.unref();
  app.addHook('onClose', async () => {
    clearInterval(timer);
  });
}
