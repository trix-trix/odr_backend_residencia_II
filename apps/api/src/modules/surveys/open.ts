import { randomUUID } from 'node:crypto';

import type { Executor } from '../../db';
import { type Ticket, satisfactionSurvey } from '../../db/schema';

/**
 * Opens the consumer's satisfaction survey for a resolved chamado. It does not gate closure (see
 * TODO.md), and a chamado resolved again keeps the survey it already has.
 */
export async function openSatisfactionSurvey(tx: Executor, current: Ticket, now: Date) {
  await tx
    .insert(satisfactionSurvey)
    .values({
      id: randomUUID(),
      version: 0,
      companyId: current.companyId,
      ticketId: current.id,
      consumerId: current.consumerId,
      status: 'PENDING',
      createdAt: now,
    })
    .onConflictDoNothing({ target: [satisfactionSurvey.companyId, satisfactionSurvey.ticketId] });
}
