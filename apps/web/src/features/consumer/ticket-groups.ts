import { useQuery } from '@tanstack/react-query';
import {
  PAGE_SIZE_DEFAULT,
  PAGE_SIZE_MAX,
  type TicketPage,
  type TicketStatus,
} from '@residencia/contracts';

import { listTickets } from '@/features/tickets/api';

export const activeStatuses = [
  'SUBMITTED',
  'ROUTED',
  'IN_SERVICE',
  'IN_NEGOTIATION',
  'IN_MEDIATION',
] as const satisfies readonly TicketStatus[];

export const ticketGroups = [
  { value: 'all', label: 'Todas' },
  { value: 'active', label: 'Em andamento' },
  { value: 'RESOLVED', label: 'Resolvidas' },
  { value: 'CLOSED', label: 'Encerradas' },
] as const;

export type TicketGroup = (typeof ticketGroups)[number]['value'];

export async function listConsumerTickets(group: TicketGroup, page: number): Promise<TicketPage> {
  if (group !== 'active') {
    return listTickets(group === 'all' ? { page } : { page, status: group });
  }

  // Each status is a disjoint, ordered stream. A row beyond the requested prefix of
  // its own stream cannot occur in that prefix of the merged result.
  const end = page * PAGE_SIZE_DEFAULT;
  const chunkSize = Math.min(end, PAGE_SIZE_MAX);
  const streams = await Promise.all(
    activeStatuses.map(async (status) => {
      const options = { status, pageSize: chunkSize, sort: '-createdAt' } as const;
      const first = await listTickets({ ...options, page: 1 });
      const rows = [...first.data];
      const last = Math.min(first.pagination.totalPages, Math.ceil(end / chunkSize));
      for (let next = 2; next <= last; next++) {
        rows.push(...(await listTickets({ ...options, page: next })).data);
      }
      return { rows, total: first.pagination.total };
    }),
  );
  const total = streams.reduce((sum, stream) => sum + stream.total, 0);
  const rows = streams.flatMap((stream) => stream.rows);
  rows.sort(
    (a, b) =>
      Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a.id < b.id ? -1 : Number(a.id > b.id)),
  );

  return {
    data: rows.slice(end - PAGE_SIZE_DEFAULT, end),
    pagination: {
      page,
      pageSize: PAGE_SIZE_DEFAULT,
      total,
      totalPages: Math.ceil(total / PAGE_SIZE_DEFAULT),
    },
  };
}

export function useConsumerTickets(group: TicketGroup, page: number, enabled = true) {
  return useQuery({
    queryKey: ['tickets', 'list', 'consumer-group', group, page],
    enabled,
    queryFn: () => listConsumerTickets(group, page),
  });
}
