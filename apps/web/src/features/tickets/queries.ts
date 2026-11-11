import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { TicketListQuery } from '@residencia/contracts';

import {
  createTicket,
  discardDraft,
  getDraft,
  getTicket,
  listTicketEvents,
  listTickets,
  saveDraft,
} from './api';

export const ticketKeys = {
  all: ['tickets'] as const,
  list: (query?: Partial<TicketListQuery>) => ['tickets', 'list', query ?? {}] as const,
  detail: (id: string) => ['tickets', 'detail', id] as const,
  events: (id: string) => ['tickets', 'events', id] as const,
  draft: ['tickets', 'draft'] as const,
};

export function useMyTickets(query?: Partial<TicketListQuery>) {
  return useQuery({
    queryKey: ticketKeys.list(query),
    queryFn: () => listTickets(query),
  });
}

export function useTicket(ticketId: string) {
  return useQuery({
    queryKey: ticketKeys.detail(ticketId),
    queryFn: () => getTicket(ticketId),
    enabled: ticketId !== '',
  });
}

export function useTicketEvents(ticketId: string) {
  return useQuery({
    queryKey: ticketKeys.events(ticketId),
    queryFn: () => listTicketEvents(ticketId),
    enabled: ticketId !== '',
  });
}

export function useCreateTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createTicket,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ticketKeys.all }),
  });
}

export function useDraft() {
  return useQuery({
    queryKey: ticketKeys.draft,
    queryFn: getDraft,
    staleTime: 0,
  });
}

export function useSaveDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveDraft,
    onSuccess: (draft) => queryClient.setQueryData(ticketKeys.draft, draft),
  });
}

export function useDiscardDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: discardDraft,
    onSuccess: () => queryClient.setQueryData(ticketKeys.draft, null),
  });
}
