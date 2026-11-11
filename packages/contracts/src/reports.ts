// Planned: the API has no report or AI routes yet.
import { z } from 'zod';

import { TicketPriority, TicketType } from './enums';
import { ResponseWarning, pageOf } from './common';

/** Rewrite rounds the author may request before choosing between the texts. */
export const SUGGESTION_MAX_ITERATIONS = 3;
export const REPORT_TEXT_MIN_LENGTH = 20;
export const REPORT_TEXT_MAX_LENGTH = 10000;
export const REWRITTEN_TEXT_MAX_LENGTH = 12000;
export const ORIGINAL_ACCESS_REASON_MIN_LENGTH = 10;

/** AI_EDITED: the shown text is a rewrite. UNFILTERED: no moderation applied. */
export const ReportBadge = z.enum(['AI_EDITED', 'UNFILTERED']);
export type ReportBadge = z.infer<typeof ReportBadge>;

export const ModerationStatus = z.enum(['NOT_APPLICABLE', 'PENDING_MODERATION', 'MODERATED']);
export type ModerationStatus = z.infer<typeof ModerationStatus>;

export const PendingReason = z.enum([
  'AI_FAILURE',
  'ITERATION_LIMIT',
  'ORIGINAL_CHOSEN',
  'NO_FACTS',
  'THREAT',
  'SPAM_OR_LANGUAGE',
]);
export type PendingReason = z.infer<typeof PendingReason>;

export const RiskSignal = z.enum(['THREAT', 'INTEGRITY', 'CRIME', 'SPAM', 'OTHER_LANGUAGE']);
export type RiskSignal = z.infer<typeof RiskSignal>;

export const DisplayedText = z.enum(['REWRITTEN', 'ORIGINAL']);
export type DisplayedText = z.infer<typeof DisplayedText>;

export const SuggestionAction = z.enum(['ACCEPT', 'EDIT', 'REFUSE', 'USE_ORIGINAL']);
export type SuggestionAction = z.infer<typeof SuggestionAction>;

export const SuggestionResult = z.enum([
  'PENDING',
  'ACCEPTED',
  'EDITED',
  'REFUSED',
  'NO_FACTS',
  'FAILED',
]);
export type SuggestionResult = z.infer<typeof SuggestionResult>;

export const SuggestionWarningCode = z.enum([
  'NO_FACTS_IN_REPORT',
  'IDENTIFIABLE_DATA',
  'SUSPICIOUS_REWRITE',
  'AI_UNAVAILABLE',
  'AI_TIMEOUT',
  'AI_QUOTA_EXCEEDED',
  'HUMAN_TRIAGE',
]);
export type SuggestionWarningCode = z.infer<typeof SuggestionWarningCode>;

/** The report as the screen shows it. The original text never comes here. */
export const ReportView = z.object({
  ticketId: z.uuid(),
  badge: ReportBadge,
  moderationStatus: ModerationStatus,
  displayedText: DisplayedText,
  /** The text the screen shows, whichever `displayedText` names. */
  text: z.string().nullable(),
  pendingReason: PendingReason.nullable(),
  riskSignal: RiskSignal.nullable(),
});
export type ReportView = z.infer<typeof ReportView>;

export const SuggestionLimit = z.object({
  max: z.number().int().min(0),
  used: z.number().int().min(0),
  remaining: z.number().int().min(0),
});
export type SuggestionLimit = z.infer<typeof SuggestionLimit>;

/** Optional on the first round; later rounds send the author's edited text. */
export const SuggestionRequest = z.object({
  reportText: z.string().trim().min(REPORT_TEXT_MIN_LENGTH).max(REPORT_TEXT_MAX_LENGTH).optional(),
});
export type SuggestionRequest = z.infer<typeof SuggestionRequest>;

export const SuggestionIteration = z.object({
  number: z.number().int().min(1).max(SUGGESTION_MAX_ITERATIONS),
  result: SuggestionResult,
  rewrittenText: z.string().max(REWRITTEN_TEXT_MAX_LENGTH).nullable(),
  suggestedCategoryId: z.uuid().nullable(),
  suggestedCategoryName: z.string().nullable(),
  confidence: z.number().min(0).max(1).nullable(),
});
export type SuggestionIteration = z.infer<typeof SuggestionIteration>;

export const SuggestionResponse = z.object({
  iteration: SuggestionIteration,
  inputText: z.string().nullable(),
  limit: SuggestionLimit,
  alerts: z.array(ResponseWarning.extend({ code: SuggestionWarningCode })),
  identifiableDataAlert: z.boolean(),
  report: ReportView,
});
export type SuggestionResponse = z.infer<typeof SuggestionResponse>;

/** Body of a 202: the rewrite is still being produced. */
export const SuggestionPending = z.object({
  iteration: z.object({
    number: z.number().int().min(1).max(SUGGESTION_MAX_ITERATIONS),
    result: z.literal('PENDING'),
  }),
});
export type SuggestionPending = z.infer<typeof SuggestionPending>;

/** The author's choice on the current suggestion. `EDIT` carries the text they wrote. */
export const SuggestionDecisionRequest = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('ACCEPT'),
    chosenCategoryId: z.uuid().optional(),
  }),
  z.object({
    action: z.literal('EDIT'),
    editedText: z.string().trim().min(REPORT_TEXT_MIN_LENGTH).max(REPORT_TEXT_MAX_LENGTH),
    chosenCategoryId: z.uuid().optional(),
  }),
  z.object({
    action: z.literal('REFUSE'),
  }),
  z.object({
    action: z.literal('USE_ORIGINAL'),
  }),
]);
export type SuggestionDecisionRequest = z.infer<typeof SuggestionDecisionRequest>;

export const SuggestionDecisionResponse = z.object({
  iteration: z.object({
    number: z.number().int().min(1).max(SUGGESTION_MAX_ITERATIONS),
    result: SuggestionResult,
  }),
  report: ReportView,
});
export type SuggestionDecisionResponse = z.infer<typeof SuggestionDecisionResponse>;

/** Why staff need the original text. Recorded in the audit trail. */
export const OriginalAccessRequest = z.object({
  reason: z.string().trim().min(ORIGINAL_ACCESS_REASON_MIN_LENGTH).max(500),
});
export type OriginalAccessRequest = z.infer<typeof OriginalAccessRequest>;

export const OriginalAccessResponse = z.object({
  reportId: z.uuid(),
  ticketId: z.uuid(),
  originalText: z.string(),
  toxicityFlag: z.boolean(),
  riskSignal: RiskSignal.nullable(),
  integrityVerified: z.boolean(),
  auditId: z.uuid(),
  accessedAt: z.iso.datetime(),
});
export type OriginalAccessResponse = z.infer<typeof OriginalAccessResponse>;

export const ModerationQueueItem = z.object({
  ticketId: z.uuid(),
  trackingCode: z.string(),
  ticketType: TicketType,
  priority: TicketPriority.nullable(),
  pendingReason: PendingReason,
  riskSignal: RiskSignal.nullable(),
  createdAt: z.iso.datetime(),
});
export type ModerationQueueItem = z.infer<typeof ModerationQueueItem>;

export const ModerationQueuePage = pageOf(ModerationQueueItem);
export type ModerationQueuePage = z.infer<typeof ModerationQueuePage>;

export const ModerateRequest = z.object({
  displayedText: DisplayedText,
  categoryId: z.uuid().optional(),
});
export type ModerateRequest = z.infer<typeof ModerateRequest>;
