import type { AccountResponse, TicketResponse } from '@residencia/contracts';

import { hasPermission } from '@/lib/permissions';

/**
 * Why `account` may not write in this chamado's conversation, or null when it may. Mirrors the
 * API: the consumer replies on their own chamado; staff reply when they work the case, or
 * supervise with TICKET_ASSIGN; nobody writes once it is closed.
 */
export function conversationReadOnlyReason(
  ticket: Pick<TicketResponse, 'status' | 'assignee'>,
  account: AccountResponse,
): string | null {
  if (ticket.status === 'CLOSED') return 'Este caso está encerrado.';
  if (account.kind === 'CONSUMER') {
    return hasPermission(account, 'TICKET_REPLY') ? null : 'Sua conta não pode responder.';
  }
  const works = ticket.assignee?.id === account.id || hasPermission(account, 'TICKET_ASSIGN');
  return hasPermission(account, 'TICKET_RESPOND') && works
    ? null
    : 'Só quem atende o caso responde ao consumidor. Assuma o atendimento para responder.';
}
