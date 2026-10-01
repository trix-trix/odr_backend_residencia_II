import type { Ticket } from '../../db/schema';
import { type Account, can } from '../auth/account';

/**
 * Who may read a chamado, and so everything filed with it. The one place scope
 * is enforced so far; reuse it for ticket reads.
 *
 * A consumer reads what they filed. Staff read what they are assigned, and with
 * TICKET_VIEW_ALL whatever their scope reaches: their sector, or everything at
 * INSTALLATION. FILIAL acts as SECTOR until filiais exist, and a chamado still
 * in triage has no sector, so only INSTALLATION reaches it. A tracking code
 * grants nothing.
 */
export function canReadTicket(
  account: Account,
  ticket: Pick<Ticket, 'consumerId' | 'assigneeId' | 'sectorId'>,
): boolean {
  if (account.kind === 'CONSUMER') {
    return can(account, 'TICKET_VIEW_OWN') && account.id === ticket.consumerId;
  }
  if (can(account, 'TICKET_VIEW_ASSIGNED') && account.id === ticket.assigneeId) {
    return true;
  }
  if (!can(account, 'TICKET_VIEW_ALL')) {
    return false;
  }
  switch (account.scope) {
    case 'INSTALLATION':
      return true;
    case 'SECTOR':
    case 'FILIAL':
      return ticket.sectorId !== null && ticket.sectorId === account.sectorId;
    case 'SELF':
      return false;
  }
}
