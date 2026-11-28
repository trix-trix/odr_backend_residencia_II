import { type SQL, and, eq, or, sql } from 'drizzle-orm';

import { type Ticket, ticket as ticketTable } from '../../db/schema';
import { type Account, can } from '../auth/account';

/**
 * Who may read a chamado, and so everything filed with it. The one place scope
 * is enforced so far; reuse it for ticket reads.
 *
 * A consumer reads what they filed. Staff read what they are assigned, and with
 * TICKET_VIEW_ALL whatever their scope reaches: their sector, or everything at
 * INSTALLATION. Confidential DENUNCIA tickets additionally require
 * DENUNCIATION_VIEW unless the caller is explicitly assigned. FILIAL acts as
 * SECTOR until filiais exist, and a chamado still in triage has no sector, so
 * only INSTALLATION reaches it. A tracking code grants nothing.
 */
export function canReadTicket(
  account: Account,
  ticket: Pick<Ticket, 'type' | 'consumerId' | 'assigneeId' | 'sectorId'>,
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
  if (ticket.type === 'DENUNCIA' && !can(account, 'DENUNCIATION_VIEW')) {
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

/**
 * `canReadTicket` as a SQL condition on the `ticket` table, for lists that must
 * filter, count and page in the database. Keep the two in step: a test checks
 * that they agree for every kind of account and scope.
 */
export function readableTicketsCondition(account: Account): SQL {
  if (account.kind === 'CONSUMER') {
    return can(account, 'TICKET_VIEW_OWN') ? eq(ticketTable.consumerId, account.id) : sql`false`;
  }
  const reachable: (SQL | undefined)[] = [
    can(account, 'TICKET_VIEW_ASSIGNED') ? eq(ticketTable.assigneeId, account.id) : undefined,
  ];
  if (can(account, 'TICKET_VIEW_ALL')) {
    const typeGuard = can(account, 'DENUNCIATION_VIEW')
      ? undefined
      : eq(ticketTable.type, 'RECLAMACAO');
    switch (account.scope) {
      case 'INSTALLATION':
        reachable.push(typeGuard ?? sql`true`);
        break;
      case 'SECTOR':
      case 'FILIAL':
        // `=` is never true against NULL, which is what "no sector" must mean here.
        if (account.sectorId !== null) {
          reachable.push(and(eq(ticketTable.sectorId, account.sectorId), typeGuard));
        }
        break;
      case 'SELF':
        break;
    }
  }
  return or(...reachable) ?? sql`false`;
}
