import {
  AcceptAgreementResponse,
  AgreementResponse,
  ExternalEnvelopeResponse,
  MediationList,
  MediationPage,
  MediationResponse,
  NoAgreementResponse,
  SignatureProviderStatusResponse,
  type AcceptAgreementRequest,
  type CloseMediationRequest,
  type CreateAgreementRequest,
  type ForwardToMediationRequest,
  type MediationListQuery,
  type NoAgreementRequest,
  type RefuseMediationRequest,
  MediationSettingsResponse,
  type UpdateMediationSettingsRequest,
} from '@residencia/contracts';
import { z } from 'zod';

import { apiRequest } from '@/lib/api/client';
import { selectedCompany } from '@/lib/company';

// The contracts define the shapes but not the paths. These follow the REST pattern of the
// routes that exist and are an assumption until the API implements them.

const AgreementListSchema = z.array(AgreementResponse);
type AgreementList = z.infer<typeof AgreementListSchema>;

const id = encodeURIComponent;

export function listMediations(
  query: Partial<Pick<MediationListQuery, 'page' | 'pageSize' | 'status'>> = {},
): Promise<MediationPage> {
  return apiRequest({
    path: '/api/mediations',
    query: { page: query.page, pageSize: query.pageSize, status: query.status },
    schema: MediationPage,
  });
}

export function listTicketMediations(ticketId: string): Promise<MediationList> {
  return apiRequest({ path: `/api/tickets/${id(ticketId)}/mediations`, schema: MediationList });
}

export function forwardToMediation(
  ticketId: string,
  body: ForwardToMediationRequest,
): Promise<MediationResponse> {
  return apiRequest({
    path: `/api/tickets/${id(ticketId)}/mediations`,
    method: 'POST',
    body,
    schema: MediationResponse,
  });
}

export function acceptMediation(mediationId: string): Promise<MediationResponse> {
  return apiRequest({
    path: `/api/mediations/${id(mediationId)}/accept`,
    method: 'POST',
    schema: MediationResponse,
  });
}

export function refuseMediation(
  mediationId: string,
  body: RefuseMediationRequest,
): Promise<MediationResponse> {
  return apiRequest({
    path: `/api/mediations/${id(mediationId)}/refuse`,
    method: 'POST',
    body,
    schema: MediationResponse,
  });
}

export function closeMediation(
  mediationId: string,
  body: CloseMediationRequest,
): Promise<MediationResponse> {
  return apiRequest({
    path: `/api/mediations/${id(mediationId)}/close`,
    method: 'POST',
    body,
    schema: MediationResponse,
  });
}

export function listTicketAgreements(ticketId: string): Promise<AgreementList> {
  return apiRequest({
    path: `/api/tickets/${id(ticketId)}/agreements`,
    schema: AgreementListSchema,
  });
}

export function createAgreement(
  ticketId: string,
  body: CreateAgreementRequest,
): Promise<AgreementResponse> {
  return apiRequest({
    path: `/api/tickets/${id(ticketId)}/agreements`,
    method: 'POST',
    body,
    schema: AgreementResponse,
  });
}

/** A party accepts or refuses exactly the text it was shown, which `termsHash` proves. */
export function answerAgreement(
  agreementId: string,
  body: AcceptAgreementRequest,
): Promise<AcceptAgreementResponse> {
  return apiRequest({
    path: `/api/agreements/${id(agreementId)}/accept`,
    method: 'POST',
    body,
    schema: AcceptAgreementResponse,
  });
}

export function recordNoAgreement(
  ticketId: string,
  body: NoAgreementRequest,
): Promise<NoAgreementResponse> {
  return apiRequest({
    path: `/api/tickets/${id(ticketId)}/no-agreement`,
    method: 'POST',
    body,
    schema: NoAgreementResponse,
  });
}

export function getSignatureProviderStatus(): Promise<SignatureProviderStatusResponse> {
  return apiRequest({
    path: '/api/signatures/status',
    schema: SignatureProviderStatusResponse,
  });
}

export function createExternalEnvelope(agreementId: string): Promise<ExternalEnvelopeResponse> {
  return apiRequest({
    path: `/api/agreements/${id(agreementId)}/external-envelope`,
    method: 'POST',
    schema: ExternalEnvelopeResponse,
  });
}

/** Direct browser download URL for the agreement's PDF receipt (carries `?company=` when in a tenant path). */
export function agreementPdfUrl(agreementId: string): string {
  const base = `/api/agreements/${id(agreementId)}/pdf`;
  const company = selectedCompany();
  return company ? `${base}?${new URLSearchParams({ company })}` : base;
}

export function getMediationSettings(): Promise<MediationSettingsResponse> {
  return apiRequest({ path: '/api/admin/mediation-settings', schema: MediationSettingsResponse });
}

export function updateMediationSettings(
  body: UpdateMediationSettingsRequest,
): Promise<MediationSettingsResponse> {
  return apiRequest({
    path: '/api/admin/mediation-settings',
    method: 'PUT',
    body,
    schema: MediationSettingsResponse,
  });
}
