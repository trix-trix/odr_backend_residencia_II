import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { CreateTicketRequest, TicketListQuery } from '@residencia/contracts';

import {
  assignTicket,
  chooseResolutionPath,
  closeTicket,
  createTicket,
  discardDraft,
  getDraft,
  getTicket,
  listTicketEvents,
  listTickets,
  prioritizeTicket,
  resolveTicket,
  routeTicket,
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
  const attempt = useRef<{ body: string; key: string } | null>(null);
  return useMutation({
    mutationFn: (body: CreateTicketRequest) => {
      const serialized = JSON.stringify(body);
      if (attempt.current?.body !== serialized)
        attempt.current = { body: serialized, key: crypto.randomUUID() };
      return createTicket(body, attempt.current.key);
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ticketKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
      ]),
  });
}

/**
 * A staff action on one chamado. Whatever it changes shows in the chamado, its andamento and
 * the lists, so all three refresh.
 */
function useTicketAction<TBody>(
  ticketId: string,
  action: (ticketId: string, body: TBody) => Promise<unknown>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TBody) => action(ticketId, body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ticketKeys.detail(ticketId) }),
        queryClient.invalidateQueries({ queryKey: ticketKeys.events(ticketId) }),
        queryClient.invalidateQueries({ queryKey: ['tickets', 'list'] }),
      ]),
  });
}

export const useRouteTicket = (ticketId: string) => useTicketAction(ticketId, routeTicket);
export const useAssignTicket = (ticketId: string) => useTicketAction(ticketId, assignTicket);
export const usePrioritizeTicket = (ticketId: string) =>
  useTicketAction(ticketId, prioritizeTicket);
export const useChooseResolutionPath = (ticketId: string) =>
  useTicketAction(ticketId, chooseResolutionPath);
export const useResolveTicket = (ticketId: string) => useTicketAction(ticketId, resolveTicket);
export const useCloseTicket = (ticketId: string) => useTicketAction(ticketId, closeTicket);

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
