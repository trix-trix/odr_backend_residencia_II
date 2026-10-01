import type { Ticket } from '../../db/schema';
import { type Actor, can } from '../domain/actor';

/**
 * Who may read a chamado, and therefore everything filed with it. This is the
 * one place AccessScope is enforced so far; reuse it for ticket reads rather
 * than writing a second rule.
 *
 * A permission names the verb and the scope bounds the object, so neither
 * alone decides. A consumer reads only what they filed, anonymous or not,
 * since both hold an account. An employee reads what they are assigned, and
 * with TICKET_VIEW_ALL whatever their scope reaches: their own sector's
 * chamados at SECTOR, every chamado at INSTALLATION.
 *
 * Filiais are not modelled, so FILIAL reaches only the employee's own sector
 * for now: narrower than intended, never wider. A chamado still in triage has
 * no sector, so only installation scope reaches it until it is routed.
 *
 * Holding a tracking code grants nothing here: it is an identifier, not a
 * credential, and how an anonymous lookup pairs it with something else is
 * undecided.
 */
export function canReadTicket(
  actor: Actor,
  ticket: Pick<Ticket, 'consumerId' | 'assigneeId' | 'sectorId'>,
): boolean {
  if (actor.kind === 'CONSUMER') {
    return can(actor, 'TICKET_VIEW_OWN') && actor.id === ticket.consumerId;
  }
  if (actor.kind !== 'EMPLOYEE') {
    return false;
  }
  if (can(actor, 'TICKET_VIEW_ASSIGNED') && actor.id === ticket.assigneeId) {
    return true;
  }
  if (!can(actor, 'TICKET_VIEW_ALL')) {
    return false;
  }
  switch (actor.scope) {
    case 'INSTALLATION':
      return true;
    case 'SECTOR':
    case 'FILIAL':
      return ticket.sectorId !== null && ticket.sectorId === actor.sectorId;
    case 'SELF':
      return false;
  }
}
