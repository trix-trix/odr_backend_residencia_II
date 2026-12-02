// Served today: submit (POST /api/tickets), list, detail and events. The rest of
// these schemas (drafts, routing, resolution, tracking) describe routes that do
// not exist yet.
import { z } from 'zod';

import {
  ResolutionPath,
  SlaStatus,
  TicketEventKind,
  TicketPriority,
  TicketStatus,
  TicketType,
} from './enums';
import { ActorRef, PageQuery, pageOf } from './common';

export const TICKET_PROBLEM_MAX_LENGTH = 255;
export const TICKET_DETAILS_MAX_LENGTH = 10000;

/** A row in a staff list or a consumer's own list. */
export const TicketSummary = z.object({
  id: z.uuid(),
  trackingCode: z.string(),
  type: TicketType,
  status: TicketStatus,
  priority: TicketPriority.nullable(),
  problem: z.string(),
  categoryId: z.uuid(),
  categoryName: z.string(),
  sectorId: z.uuid().nullable(),
  assigneeId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  firstResponseDueAt: z.iso.datetime(),
  firstRespondedAt: z.iso.datetime().nullable(),
  consumerReplyDueAt: z.iso.datetime().nullable(),
  slaStatus: SlaStatus,
});
export type TicketSummary = z.infer<typeof TicketSummary>;

/** The full chamado. */
export const TicketResponse = TicketSummary.extend({
  details: z.string().nullable(),
  incidentDate: z.iso.date().nullable(),
  involved: z.string().nullable(),
  proposedSolution: z.string().nullable(),
  resolutionPath: ResolutionPath.nullable(),
  resolution: z.string().nullable(),
  resolvedAt: z.iso.datetime().nullable(),
  closedAt: z.iso.datetime().nullable(),
  sectorName: z.string().nullable(),
  assignee: ActorRef.nullable(),
});
export type TicketResponse = z.infer<typeof TicketResponse>;

export const TicketListQuery = PageQuery.extend({
  status: TicketStatus.optional(),
  type: TicketType.optional(),
  categoryId: z.uuid().optional(),
  sectorId: z.uuid().optional(),
  assigneeId: z.uuid().optional(),
  q: z.string().trim().min(1).max(100).optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  sort: z.enum(['createdAt', '-createdAt', 'updatedAt', '-updatedAt']).default('-createdAt'),
});
export type TicketListQuery = z.infer<typeof TicketListQuery>;

export const TicketPage = pageOf(TicketSummary);
export type TicketPage = z.infer<typeof TicketPage>;

export const CreateTicketRequest = z.object({
  type: TicketType,
  categoryId: z.uuid(),
  problem: z.string().trim().min(1).max(TICKET_PROBLEM_MAX_LENGTH),
  details: z.string().trim().max(TICKET_DETAILS_MAX_LENGTH).optional(),
  // PostgreSQL dates start at 0001-01-01; the column also checks it.
  incidentDate: z.iso
    .date()
    .refine((value) => value >= '0001-01-01', { message: 'Invalid date' })
    .optional(),
  involved: z.string().trim().max(500).optional(),
  proposedSolution: z.string().trim().max(1000).optional(),
});
export type CreateTicketRequest = z.infer<typeof CreateTicketRequest>;

/** Every field of the create request except `type`, each optional. */
export const UpdateTicketRequest = CreateTicketRequest.omit({ type: true })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Send at least one field to change.',
  });
export type UpdateTicketRequest = z.infer<typeof UpdateTicketRequest>;

/** An unsent draft, kept by the consumer until they submit it; any field, `categoryId` included, may be missing. */
export const DraftResponse = z.object({
  data: CreateTicketRequest.partial(),
  updatedAt: z.iso.datetime(),
});
export type DraftResponse = z.infer<typeof DraftResponse>;

export const SaveDraftRequest = z.object({
  data: CreateTicketRequest.partial(),
});
export type SaveDraftRequest = z.infer<typeof SaveDraftRequest>;

/** Confirms the consumer has read the summary before the chamado is filed. */
export const SubmitTicketRequest = z.object({
  confirm: z.literal(true),
});
export type SubmitTicketRequest = z.infer<typeof SubmitTicketRequest>;

export const SubmitTicketResponse = z.object({
  ticket: TicketResponse,
  trackingCode: z.string(),
  trackingCodeNotice: z.string(),
});
export type SubmitTicketResponse = z.infer<typeof SubmitTicketResponse>;

export const TrackingCodeParam = z.object({
  trackingCode: z.string().trim().min(1).max(32),
});
export type TrackingCodeParam = z.infer<typeof TrackingCodeParam>;

export const RouteTicketRequest = z.object({
  sectorId: z.uuid(),
});
export type RouteTicketRequest = z.infer<typeof RouteTicketRequest>;

export const AssignTicketRequest = z.object({
  assigneeId: z.uuid(),
});
export type AssignTicketRequest = z.infer<typeof AssignTicketRequest>;

/** An employee eligible to be assigned a chamado. */
export const AssigneeOption = z.object({
  id: z.uuid(),
  name: z.string(),
  sectorId: z.uuid().nullable(),
  sectorName: z.string().nullable(),
});
export type AssigneeOption = z.infer<typeof AssigneeOption>;

export const AssigneeList = z.array(AssigneeOption);
export type AssigneeList = z.infer<typeof AssigneeList>;

export const PrioritizeTicketRequest = z.object({
  priority: TicketPriority,
});
export type PrioritizeTicketRequest = z.infer<typeof PrioritizeTicketRequest>;

/** Staff notes are internal unless `notePublic` is true; then the consumer reads them too. */
const notePublic = z.boolean().optional();

export const ChooseResolutionPathRequest = z.object({
  path: ResolutionPath,
  note: z.string().trim().max(500).optional(),
  notePublic,
});
export type ChooseResolutionPathRequest = z.infer<typeof ChooseResolutionPathRequest>;

export const ResolveTicketRequest = z.object({
  resolutionPath: ResolutionPath,
  resolution: z.string().trim().min(1).max(5000),
});
export type ResolveTicketRequest = z.infer<typeof ResolveTicketRequest>;

export const ReopenTicketRequest = z.object({
  reason: z.string().trim().min(1).max(500),
  /** Only staff choose: a consumer's own reason is always theirs to read. */
  notePublic,
});
export type ReopenTicketRequest = z.infer<typeof ReopenTicketRequest>;

export const CloseTicketRequest = z.object({
  note: z.string().trim().max(500).optional(),
  notePublic,
});
export type CloseTicketRequest = z.infer<typeof CloseTicketRequest>;

/**
 * One entry in a chamado's andamento. `note` is null when the event carries none, and for a
 * consumer also when the note is internal. `notePublic` says whether the consumer reads the note.
 */
export const TicketEventResponse = z.object({
  id: z.uuid(),
  ticketId: z.uuid(),
  kind: TicketEventKind,
  actor: ActorRef,
  note: z.string().nullable(),
  notePublic: z.boolean(),
  occurredAt: z.iso.datetime(),
});
export type TicketEventResponse = z.infer<typeof TicketEventResponse>;

export const TicketEventList = z.array(TicketEventResponse);
export type TicketEventList = z.infer<typeof TicketEventList>;
