// A chamado's mediation phase and the agreements put to its parties. The ticket stays the aggregate
// (status IN_MEDIATION, each step in its andamento); the API keeps these in their own tables.
import { z } from 'zod';

import { CreateUploadRequest, UploadTarget } from './attachments';
import { PageQuery, RowVersion, pageOf } from './common';

export const MediationStatus = z.enum([
  'FORWARDED',
  'REFUSED',
  'IN_PROGRESS',
  'AGREEMENT_PENDING',
  'CLOSED',
  /** Nobody took it up before its response deadline; the chamado went back to service. */
  'DEADLINE_EXPIRED',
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

/** Electronic signature provider backing an agreement. `INTERNAL` uses built-in cryptographic evidence. */
export const SignatureProvider = z.enum(['INTERNAL', 'GOVBR', 'CLICKSIGN', 'DOCUSIGN']);
export type SignatureProvider = z.infer<typeof SignatureProvider>;

/** How a party signed: in-platform SHA-256 acceptance or externally signed PAdES/PKCS#7 PDF. */
export const SignatureMethod = z.enum(['INTERNAL', 'EXTERNAL_PDF']);
export type SignatureMethod = z.infer<typeof SignatureMethod>;

/** Lifecycle of an external signature envelope when an external provider is enabled. */
export const ExternalSignatureStatus = z.enum(['NONE', 'PENDING', 'SIGNED', 'DECLINED', 'EXPIRED']);
export type ExternalSignatureStatus = z.infer<typeof ExternalSignatureStatus>;

export const SignatureProviderStatusResponse = z.object({
  provider: SignatureProvider,
  externalEnabled: z.boolean(),
});
export type SignatureProviderStatusResponse = z.infer<typeof SignatureProviderStatusResponse>;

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
  /** Internal unless true; see ChooseResolutionPathRequest. */
  notePublic: z.boolean().optional(),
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

/** Cryptographic metadata extracted from a verified PAdES/PKCS#7 signed PDF uploaded by a party. */
export const AgreementSignedDocumentEvidence = z.object({
  id: z.uuid(),
  filename: z.string(),
  sizeBytes: z.number().int().positive(),
  sha256: z.string().length(64),
  signerCommonName: z.string(),
  issuerCommonName: z.string().nullable(),
  certificateSerial: z.string().nullable(),
  /** Timestamp declared inside the PKCS#7 signature attributes (distinct from server clock). */
  certificateSigningTime: z.iso.datetime().nullable(),
  digestAlgorithm: z.string(),
  /** Server-clock timestamp when PAdES verification and acceptance were recorded. */
  verifiedAt: z.iso.datetime(),
});
export type AgreementSignedDocumentEvidence = z.infer<typeof AgreementSignedDocumentEvidence>;

/** Cryptographic audit evidence recorded when a party electronically signs an agreement. */
export const AgreementSignatureEvidence = z.object({
  method: SignatureMethod,
  signerName: z.string(),
  /** Masked document (e.g. ***.456.789-**) or identifier for LGPD-safe display. */
  signerIdentifier: z.string().nullable(),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
  signatureHash: z.string().length(64),
  provider: SignatureProvider,
  externalSignatureId: z.string().nullable(),
  signedAt: z.iso.datetime(),
  signedDocument: AgreementSignedDocumentEvidence.nullable(),
});
export type AgreementSignatureEvidence = z.infer<typeof AgreementSignatureEvidence>;

/** `accepted` is null while the party has not answered yet. */
export const AgreementAcceptance = z.object({
  party: AgreementParty,
  accepted: z.boolean().nullable(),
  acceptedAt: z.iso.datetime().nullable(),
  signature: AgreementSignatureEvidence.nullable(),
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
  signatureProvider: SignatureProvider,
  externalEnvelopeId: z.string().nullable(),
  externalSigningUrl: z.string().nullable(),
  externalStatus: ExternalSignatureStatus,
});
export type AgreementResponse = z.infer<typeof AgreementResponse>;

export const CreateAgreementRequest = z.object({
  mediationId: z.uuid().optional(),
  terms: z.string().trim().min(1).max(5000),
  /** Omitted, the company's agreement-acceptance deadline applies (MediationSettings). */
  acceptanceDeadlineAt: z.iso.datetime().optional(),
});
export type CreateAgreementRequest = z.infer<typeof CreateAgreementRequest>;

export const AcceptAgreementRequest = z.object({
  accepted: z.boolean(),
  termsHash: z.string().length(64),
  /** Full name declared by the signer in the signature modal. */
  signerName: z.string().trim().min(2).max(160).optional(),
  /** Optional CPF/CNPJ or identifier (stored hashed + masked for LGPD safety). */
  signerDocument: z.string().trim().min(4).max(32).optional(),
  /** Explicit declaration confirming the signer read and agrees to the terms. */
  consentConfirmed: z.boolean().optional(),
});
export type AcceptAgreementRequest = z.infer<typeof AcceptAgreementRequest>;

export const AcceptAgreementResponse = z.object({
  agreementId: z.uuid(),
  party: AgreementParty,
  accepted: z.boolean(),
  acceptedAt: z.iso.datetime(),
  agreementStatus: AgreementStatus,
  pendingParties: z.array(AgreementParty),
  signature: AgreementSignatureEvidence.nullable(),
});
export type AcceptAgreementResponse = z.infer<typeof AcceptAgreementResponse>;

export const StartSignedDocumentUploadRequest = CreateUploadRequest;
export type StartSignedDocumentUploadRequest = z.infer<typeof StartSignedDocumentUploadRequest>;

export const StartSignedDocumentUploadResponse = z.object({
  documentId: z.uuid(),
  party: AgreementParty,
  upload: UploadTarget,
});
export type StartSignedDocumentUploadResponse = z.infer<typeof StartSignedDocumentUploadResponse>;

export const CompleteSignedDocumentUploadRequest = z.object({
  termsHash: z.string().length(64),
  signerName: z.string().trim().min(2).max(160).optional(),
  signerDocument: z.string().trim().min(4).max(32).optional(),
  consentConfirmed: z.boolean().optional(),
});
export type CompleteSignedDocumentUploadRequest = z.infer<
  typeof CompleteSignedDocumentUploadRequest
>;

export const ExternalEnvelopeResponse = z.object({
  agreementId: z.uuid(),
  provider: SignatureProvider,
  externalEnvelopeId: z.string(),
  externalSigningUrl: z.string(),
  externalStatus: ExternalSignatureStatus,
});
export type ExternalEnvelopeResponse = z.infer<typeof ExternalEnvelopeResponse>;

export const ExternalSignatureWebhookRequest = z.object({
  envelopeId: z.string().min(1).max(160),
  party: AgreementParty,
  status: z.enum(['SIGNED', 'DECLINED', 'EXPIRED']),
  signerName: z.string().trim().min(1).max(160).optional(),
  signerDocument: z.string().trim().min(4).max(32).optional(),
  externalSignatureId: z.string().min(1).max(160).optional(),
  signedAt: z.iso.datetime().optional(),
});
export type ExternalSignatureWebhookRequest = z.infer<typeof ExternalSignatureWebhookRequest>;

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

/** Deadlines a company sets for its mediations, in calendar days. */
export const MEDIATION_DEADLINE_DEFAULT_DAYS = 10;
export const MEDIATION_DEADLINE_MAX_DAYS = 90;

const deadlineDays = z.number().int().min(1).max(MEDIATION_DEADLINE_MAX_DAYS);

/**
 * `responseDays`: how long a forwarded mediation waits for a mediator to take it before it expires
 * (`DEADLINE_EXPIRED`) and the chamado returns to service. `agreementAcceptanceDays`: how long the
 * parties have to sign an agreement whose proposer set no deadline. `version` is null until saved.
 */
export const MediationSettingsResponse = z.object({
  responseDays: deadlineDays,
  agreementAcceptanceDays: deadlineDays,
  version: RowVersion.nullable(),
});
export type MediationSettingsResponse = z.infer<typeof MediationSettingsResponse>;

export const UpdateMediationSettingsRequest = z.object({
  responseDays: deadlineDays,
  agreementAcceptanceDays: deadlineDays,
  version: RowVersion.optional(),
});
export type UpdateMediationSettingsRequest = z.infer<typeof UpdateMediationSettingsRequest>;
