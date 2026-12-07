import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { MediationListQuery, UpdateMediationSettingsRequest } from '@residencia/contracts';

import { conversationKeys } from '@/features/conversations/queries';
import { ticketKeys } from '@/features/tickets/queries';

import {
  acceptMediation,
  answerAgreement,
  closeMediation,
  createAgreement,
  createExternalEnvelope,
  forwardToMediation,
  getMediationSettings,
  getSignatureProviderStatus,
  listMediations,
  listTicketAgreements,
  listTicketMediations,
  recordNoAgreement,
  refuseMediation,
  updateMediationSettings,
  uploadSignedAgreementDocument,
} from './api';

type ListQuery = Partial<Pick<MediationListQuery, 'page' | 'pageSize' | 'status'>>;

export const mediationKeys = {
  all: ['mediation'] as const,
  list: (query?: ListQuery) => ['mediation', 'list', query ?? {}] as const,
  forTicket: (ticketId: string) => ['mediation', 'ticket', ticketId] as const,
  agreements: (ticketId: string) => ['mediation', 'agreements', ticketId] as const,
};

export function useMediations(query?: ListQuery) {
  return useQuery({
    queryKey: mediationKeys.list(query),
    queryFn: () => listMediations(query),
  });
}

export function useTicketMediations(ticketId: string) {
  return useQuery({
    queryKey: mediationKeys.forTicket(ticketId),
    queryFn: () => listTicketMediations(ticketId),
    enabled: ticketId !== '',
  });
}

export function useTicketAgreements(ticketId: string) {
  return useQuery({
    queryKey: mediationKeys.agreements(ticketId),
    queryFn: () => listTicketAgreements(ticketId),
    enabled: ticketId !== '',
  });
}

/**
 * Mediation changes the mediation lists, the chamado's status and andamento, and its conversations
 * (accepting opens the MEDIATION one, closing shuts it).
 */
function useRefreshAfter(ticketId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: mediationKeys.all }),
      queryClient.invalidateQueries({ queryKey: ticketKeys.detail(ticketId) }),
      queryClient.invalidateQueries({ queryKey: ticketKeys.events(ticketId) }),
      queryClient.invalidateQueries({ queryKey: conversationKeys.forTicket(ticketId) }),
      // An agreement taking effect resolves the chamado and opens its survey.
      queryClient.invalidateQueries({ queryKey: ticketKeys.satisfaction(ticketId) }),
    ]);
}

export function useForwardToMediation(ticketId: string) {
  const refresh = useRefreshAfter(ticketId);
  return useMutation({
    mutationFn: (body: Parameters<typeof forwardToMediation>[1]) =>
      forwardToMediation(ticketId, body),
    onSuccess: refresh,
  });
}

export function useAcceptMediation(ticketId: string) {
  const refresh = useRefreshAfter(ticketId);
  return useMutation({
    mutationFn: (mediationId: string) => acceptMediation(mediationId),
    onSuccess: refresh,
  });
}

export function useRefuseMediation(ticketId: string) {
  const refresh = useRefreshAfter(ticketId);
  return useMutation({
    mutationFn: ({
      mediationId,
      body,
    }: {
      mediationId: string;
      body: Parameters<typeof refuseMediation>[1];
    }) => refuseMediation(mediationId, body),
    onSuccess: refresh,
  });
}

export function useCloseMediation(ticketId: string) {
  const refresh = useRefreshAfter(ticketId);
  return useMutation({
    mutationFn: ({
      mediationId,
      body,
    }: {
      mediationId: string;
      body: Parameters<typeof closeMediation>[1];
    }) => closeMediation(mediationId, body),
    onSuccess: refresh,
  });
}

export function useCreateAgreement(ticketId: string) {
  const refresh = useRefreshAfter(ticketId);
  return useMutation({
    mutationFn: (body: Parameters<typeof createAgreement>[1]) => createAgreement(ticketId, body),
    onSuccess: refresh,
  });
}

export function useAnswerAgreement(ticketId: string) {
  const refresh = useRefreshAfter(ticketId);
  return useMutation({
    mutationFn: ({
      agreementId,
      body,
    }: {
      agreementId: string;
      body: Parameters<typeof answerAgreement>[1];
    }) => answerAgreement(agreementId, body),
    onSuccess: refresh,
  });
}

export function useRecordNoAgreement(ticketId: string) {
  const refresh = useRefreshAfter(ticketId);
  return useMutation({
    mutationFn: (body: Parameters<typeof recordNoAgreement>[1]) =>
      recordNoAgreement(ticketId, body),
    onSuccess: refresh,
  });
}

export function useSignatureProviderStatus() {
  return useQuery({
    queryKey: ['signatures', 'status'] as const,
    queryFn: getSignatureProviderStatus,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

export function useCreateExternalEnvelope(ticketId: string) {
  const refresh = useRefreshAfter(ticketId);
  return useMutation({
    mutationFn: (agreementId: string) => createExternalEnvelope(agreementId),
    onSuccess: refresh,
  });
}

export function useUploadSignedAgreementDocument(ticketId: string) {
  const refresh = useRefreshAfter(ticketId);
  return useMutation({
    mutationFn: ({
      agreementId,
      file,
      body,
    }: {
      agreementId: string;
      file: File;
      body: Parameters<typeof uploadSignedAgreementDocument>[2];
    }) => uploadSignedAgreementDocument(agreementId, file, body),
    onSuccess: refresh,
  });
}

const mediationSettingsKey = ['mediation', 'settings'] as const;

export function useMediationSettings() {
  return useQuery({ queryKey: mediationSettingsKey, queryFn: getMediationSettings });
}

export function useUpdateMediationSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateMediationSettingsRequest) => updateMediationSettings(body),
    onSuccess: (saved) => queryClient.setQueryData(mediationSettingsKey, saved),
  });
}
