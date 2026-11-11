import { useQuery } from '@tanstack/react-query';

import { listTicketAttachments } from './api';

export const attachmentKeys = {
  ticket: (ticketId: string) => ['attachments', 'ticket', ticketId] as const,
};

export function useTicketAttachments(ticketId: string) {
  return useQuery({
    queryKey: attachmentKeys.ticket(ticketId),
    queryFn: () => listTicketAttachments(ticketId),
    enabled: ticketId !== '',
  });
}
