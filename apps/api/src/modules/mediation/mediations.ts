import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import type { MediationResponse, MediationStatus } from '@residencia/contracts';
import { and, eq, inArray, lt } from 'drizzle-orm';

import { type Executor, isUniqueViolation } from '../../db';
import { type Mediation, agreement, mediation } from '../../db/schema';
import { addCalendarDays } from '../tickets/sla';
import { readMediationSettings } from './settings';

/** A mediation still under way; at most one per chamado (`mediation_one_active_per_ticket`). */
export const ACTIVE_MEDIATION: readonly MediationStatus[] = [
  'FORWARDED',
  'IN_PROGRESS',
  'AGREEMENT_PENDING',
];

export function mediationResponse(m: Mediation): MediationResponse {
  return {
    id: m.id,
    ticketId: m.ticketId,
    mediatorId: m.mediatorId,
    status: m.status,
    refusalJustification: m.refusalJustification,
    responseDeadlineAt: m.responseDeadlineAt?.toISOString() ?? null,
    startedAt: m.startedAt?.toISOString() ?? null,
    closedAt: m.closedAt?.toISOString() ?? null,
    conversationId: m.conversationId,
  };
}

export async function activeMediation(
  tx: Executor,
  ticketId: string,
  statuses: readonly MediationStatus[] = ACTIVE_MEDIATION,
): Promise<Mediation | undefined> {
  const [found] = await tx
    .select()
    .from(mediation)
    .where(and(eq(mediation.ticketId, ticketId), inArray(mediation.status, statuses)));
  return found;
}

/** Forwards a chamado to mediation: a FORWARDED row no mediator has taken yet. 409 if one is open. */
export async function openMediation(
  tx: Executor,
  companyId: string,
  ticketId: string,
  now: Date,
): Promise<Mediation> {
  if (await activeMediation(tx, ticketId)) {
    throw httpErrors.conflict('Ticket already has an open mediation');
  }
  try {
    const [row] = await tx
      .insert(mediation)
      .values({
        id: randomUUID(),
        version: 0,
        companyId,
        ticketId,
        mediatorId: null,
        conversationId: null,
        status: 'FORWARDED',
        refusalJustification: null,
        // A mediator must take it up within the company's response deadline (see deadlines.ts).
        responseDeadlineAt: addCalendarDays(now, (await readMediationSettings(tx)).responseDays),
        startedAt: null,
        closedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    if (!row) throw new Error('Mediation insert returned nothing');
    return row;
  } catch (error) {
    // A concurrent forward committed first; the throw rolls this transaction back.
    if (isUniqueViolation(error, 'mediation_one_active_per_ticket')) {
      throw httpErrors.conflict('Ticket already has an open mediation');
    }
    throw error;
  }
}

/** Writes a mediation if it is still the version that was read; 409 otherwise. */
export async function updateMediation(
  tx: Executor,
  current: Mediation,
  set: Partial<Omit<Mediation, 'id' | 'version' | 'companyId' | 'ticketId' | 'createdAt'>>,
  now: Date,
): Promise<Mediation> {
  const [row] = await tx
    .update(mediation)
    .set({ ...set, version: current.version + 1, updatedAt: now })
    .where(and(eq(mediation.id, current.id), eq(mediation.version, current.version)))
    .returning();
  if (!row) throw httpErrors.conflict('Mediation changed; reload and try again');
  return row;
}

/**
 * Expires a chamado's pending agreements: those past their deadline, or all of them with `all`.
 * A mediation left waiting on an agreement that no longer stands goes back to IN_PROGRESS.
 */
export async function expireAgreements(
  tx: Executor,
  ticketId: string,
  now: Date,
  options: { all: boolean },
): Promise<void> {
  const expired = await tx
    .update(agreement)
    .set({ status: 'EXPIRED' })
    .where(
      and(
        eq(agreement.ticketId, ticketId),
        eq(agreement.status, 'PENDING'),
        options.all ? undefined : lt(agreement.acceptanceDeadlineAt, now),
      ),
    )
    .returning({ mediationId: agreement.mediationId });
  await releaseWaitingMediations(
    tx,
    expired.flatMap((row) => (row.mediationId ? [row.mediationId] : [])),
    now,
  );
}

/** Mediations among `ids` that wait on an agreement but no longer have a pending one. */
export async function releaseWaitingMediations(
  tx: Executor,
  ids: readonly string[],
  now: Date,
): Promise<void> {
  if (ids.length === 0) return;
  const waiting = await tx
    .select()
    .from(mediation)
    .where(and(inArray(mediation.id, [...ids]), eq(mediation.status, 'AGREEMENT_PENDING')));
  for (const row of waiting) {
    const [stillPending] = await tx
      .select({ id: agreement.id })
      .from(agreement)
      .where(and(eq(agreement.mediationId, row.id), eq(agreement.status, 'PENDING')))
      .limit(1);
    if (!stillPending) await updateMediation(tx, row, { status: 'IN_PROGRESS' }, now);
  }
}
