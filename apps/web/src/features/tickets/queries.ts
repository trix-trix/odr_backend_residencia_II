import { useRef } from 'react';
import { type QueryKey, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  CreateTicketRequest,
  SubmitSatisfactionRequest,
  TicketListQuery,
} from '@residencia/contracts';

import { conversationKeys } from '@/features/conversations/queries';

import {
  assignTicket,
  chooseResolutionPath,
  closeTicket,
  createTicket,
  discardDraft,
  getDraft,
  getTicket,
  getTicketSatisfaction,
  listTicketEvents,
  listTickets,
  prioritizeTicket,
  reopenTicket,
  resolveTicket,
  routeTicket,
  saveDraft,
  submitTicketSatisfaction,
} from './api';

export const ticketKeys = {
  all: ['tickets'] as const,
  list: (query?: Partial<TicketListQuery>) => ['tickets', 'list', query ?? {}] as const,
  detail: (id: string) => ['tickets', 'detail', id] as const,
  events: (id: string) => ['tickets', 'events', id] as const,
  satisfaction: (id: string) => ['tickets', 'satisfaction', id] as const,
  draft: ['tickets', 'draft'] as const,
};

export function useMyTickets(query?: Partial<TicketListQuery>, enabled = true) {
  return useQuery({
    queryKey: ticketKeys.list(query),
    enabled,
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

export function useTicketSatisfaction(ticketId: string, enabled = true) {
  return useQuery({
    queryKey: ticketKeys.satisfaction(ticketId),
    queryFn: () => getTicketSatisfaction(ticketId),
    enabled: ticketId !== '' && enabled,
  });
}

export function useSubmitTicketSatisfaction(ticketId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SubmitSatisfactionRequest) => submitTicketSatisfaction(ticketId, body),
    onSuccess: (survey) => queryClient.setQueryData(ticketKeys.satisfaction(ticketId), survey),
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
 * the lists, so all three refresh, as does the survey that resolving opens. `alsoRefresh` names
 * whatever else the action touches.
 */
function useTicketAction<TBody>(
  ticketId: string,
  action: (ticketId: string, body: TBody) => Promise<unknown>,
  alsoRefresh: readonly QueryKey[] = [],
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TBody) => action(ticketId, body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ticketKeys.detail(ticketId) }),
        queryClient.invalidateQueries({ queryKey: ticketKeys.events(ticketId) }),
        queryClient.invalidateQueries({ queryKey: ['tickets', 'list'] }),
        queryClient.invalidateQueries({ queryKey: ticketKeys.satisfaction(ticketId) }),
        ...alsoRefresh.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ]),
  });
}

export const useRouteTicket = (ticketId: string) => useTicketAction(ticketId, routeTicket);
export const useAssignTicket = (ticketId: string) => useTicketAction(ticketId, assignTicket);
export const usePrioritizeTicket = (ticketId: string) =>
  useTicketAction(ticketId, prioritizeTicket);
// Choosing mediation opens one, so the mediation lists and the chamado's conversations refresh too.
// The literal matches `mediationKeys.all`, which importing would make a cycle.
export const useChooseResolutionPath = (ticketId: string) =>
  useTicketAction(ticketId, chooseResolutionPath, [
    ['mediation'],
    conversationKeys.forTicket(ticketId),
  ]);
export const useResolveTicket = (ticketId: string) => useTicketAction(ticketId, resolveTicket);
export const useReopenTicket = (ticketId: string) => useTicketAction(ticketId, reopenTicket);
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
