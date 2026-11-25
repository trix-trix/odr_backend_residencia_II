// A chamado's mediation phase and the agreements put to its parties. The ticket stays the aggregate
// (status IN_MEDIATION, each step in its andamento); the API keeps these in their own tables.
import { z } from 'zod';

import { PageQuery, pageOf } from './common';

export const MediationStatus = z.enum([
  'FORWARDED',
  'REFUSED',
  'IN_PROGRESS',
  'AGREEMENT_PENDING',
  'CLOSED',
]);
export type MediationStatus = z.infer<typeof MediationStatus>;

export const AgreementStatus = z.enum(['PENDING', 'EFFECTIVE', 'EXPIRED']);
export type AgreementStatus = z.infer<typeof AgreementStatus>;

/** A party whose acceptance an agreement needs. Only all of them accepting makes it effective. */
export const AgreementParty = z.enum(['CONSUMER', 'COLLABORATOR', 'COMPANY']);
export type AgreementParty = z.infer<typeof AgreementParty>;

/** Why a mediation ended without an agreement. `isAutomatic` on the response tells a system close apart. */
export const NoAgreementReason = z.enum(['PARTY_REFUSAL', 'NO_AGREEMENT', 'DEADLINE_EXPIRED']);
export type NoAgreementReason = z.infer<typeof NoAgreementReason>;

export const MediationResponse = z.object({
  id: z.uuid(),
  ticketId: z.uuid(),
  mediatorId: z.uuid().nullable(),
  status: MediationStatus,
  refusalJustification: z.string().nullable(),
  responseDeadlineAt: z.iso.datetime().nullable(),
  startedAt: z.iso.datetime().nullable(),
  closedAt: z.iso.datetime().nullable(),
  conversationId: z.uuid().nullable(),
});
export type MediationResponse = z.infer<typeof MediationResponse>;

export const MediationList = z.array(MediationResponse);
export type MediationList = z.infer<typeof MediationList>;

export const MediationListQuery = PageQuery.extend({
  status: MediationStatus.optional(),
});
export type MediationListQuery = z.infer<typeof MediationListQuery>;

export const MediationPage = pageOf(MediationResponse);
export type MediationPage = z.infer<typeof MediationPage>;

export const ForwardToMediationRequest = z.object({
  note: z.string().trim().max(500).optional(),
});
export type ForwardToMediationRequest = z.infer<typeof ForwardToMediationRequest>;

export const RefuseMediationRequest = z.object({
  justification: z.string().trim().min(1).max(1000),
});
export type RefuseMediationRequest = z.infer<typeof RefuseMediationRequest>;

export const CloseMediationRequest = z.object({
  outcome: z.enum(['AGREEMENT', 'NO_AGREEMENT']),
});
export type CloseMediationRequest = z.infer<typeof CloseMediationRequest>;

/** `accepted` is null while the party has not answered yet. */
export const AgreementAcceptance = z.object({
  party: AgreementParty,
  accepted: z.boolean().nullable(),
  acceptedAt: z.iso.datetime().nullable(),
});
export type AgreementAcceptance = z.infer<typeof AgreementAcceptance>;

/** `termsHash` is the SHA-256 of `terms`; a party accepts exactly the text it was shown. */
export const AgreementResponse = z.object({
  id: z.uuid(),
  ticketId: z.uuid(),
  mediationId: z.uuid().nullable(),
  terms: z.string(),
  termsHash: z.string().length(64),
  status: AgreementStatus,
  acceptanceDeadlineAt: z.iso.datetime(),
  acceptances: z.array(AgreementAcceptance),
  createdAt: z.iso.datetime(),
  effectiveAt: z.iso.datetime().nullable(),
});
export type AgreementResponse = z.infer<typeof AgreementResponse>;

export const CreateAgreementRequest = z.object({
  mediationId: z.uuid().optional(),
  terms: z.string().trim().min(1).max(5000),
  acceptanceDeadlineAt: z.iso.datetime(),
});
export type CreateAgreementRequest = z.infer<typeof CreateAgreementRequest>;

export const AcceptAgreementRequest = z.object({
  accepted: z.boolean(),
  termsHash: z.string().length(64),
});
export type AcceptAgreementRequest = z.infer<typeof AcceptAgreementRequest>;

export const AcceptAgreementResponse = z.object({
  agreementId: z.uuid(),
  party: AgreementParty,
  accepted: z.boolean(),
  acceptedAt: z.iso.datetime(),
  agreementStatus: AgreementStatus,
  pendingParties: z.array(AgreementParty),
});
export type AcceptAgreementResponse = z.infer<typeof AcceptAgreementResponse>;

export const NoAgreementRequest = z.object({
  reason: NoAgreementReason,
});
export type NoAgreementRequest = z.infer<typeof NoAgreementRequest>;

export const NoAgreementResponse = z.object({
  ticketId: z.uuid(),
  reason: NoAgreementReason,
  isAutomatic: z.boolean(),
  registeredAt: z.iso.datetime(),
});
export type NoAgreementResponse = z.infer<typeof NoAgreementResponse>;
