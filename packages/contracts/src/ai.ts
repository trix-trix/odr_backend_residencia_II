import { z } from 'zod';

import { MESSAGE_MAX_LENGTH } from './conversations';
import { TicketType } from './enums';
import { TICKET_PROBLEM_MAX_LENGTH } from './tickets';

// Optional AI assistance. Every result is a suggestion a person reviews: nothing here is applied,
// sent or filed by the API on its own.

/** The provider an installation runs; `disabled` means no assistance at all. */
export const AiProvider = z.enum(['disabled', 'mock', 'gemini', 'openai', 'anthropic']);
export type AiProvider = z.infer<typeof AiProvider>;

export const AiStatusResponse = z.object({
  enabled: z.boolean(),
  provider: AiProvider,
});
export type AiStatusResponse = z.infer<typeof AiStatusResponse>;

/** `CAUTION` asks the author to revise; `BLOCKED` text should not be used as written. */
export const AiModerationStatus = z.enum(['NONE', 'CAUTION', 'BLOCKED']);
export type AiModerationStatus = z.infer<typeof AiModerationStatus>;

export const AiModerationResult = z.object({
  status: AiModerationStatus,
  /** Why, in Portuguese, for the person to read. Empty when the status is `NONE`. */
  warnings: z.array(z.string()),
});
export type AiModerationResult = z.infer<typeof AiModerationResult>;

/** The same limits as the chamado's `problem` and `proposedSolution`. */
export const COMPLAINT_ASSIST_REQUEST_MAX_LENGTH = 1000;

export const ComplaintAssistRequest = z.object({
  problem: z.string().trim().min(1).max(TICKET_PROBLEM_MAX_LENGTH),
  /** What the consumer wants as a solution, when they have said it. */
  request: z.string().trim().max(COMPLAINT_ASSIST_REQUEST_MAX_LENGTH).optional(),
});
export type ComplaintAssistRequest = z.infer<typeof ComplaintAssistRequest>;

export const ComplaintAssistResponse = z.object({
  improvedProblem: z.string().max(TICKET_PROBLEM_MAX_LENGTH),
  improvedRequest: z.string().max(COMPLAINT_ASSIST_REQUEST_MAX_LENGTH).nullable(),
  /** One of the company's enabled categories, or null when none fits. */
  suggestedCategoryId: z.uuid().nullable(),
  suggestedCategoryName: z.string().nullable(),
  suggestedTicketType: TicketType,
  moderation: AiModerationResult,
  /** Tips for a clearer report, in Portuguese. */
  notes: z.array(z.string()),
});
export type ComplaintAssistResponse = z.infer<typeof ComplaintAssistResponse>;

export const AiSentiment = z.enum(['CALM', 'FRUSTRATED', 'URGENT']);
export type AiSentiment = z.infer<typeof AiSentiment>;

export const TicketAiSummaryResponse = z.object({
  summary: z.string(),
  keyPoints: z.array(z.string()),
  suggestedNextStep: z.string(),
  sentiment: AiSentiment,
});
export type TicketAiSummaryResponse = z.infer<typeof TicketAiSummaryResponse>;

export const AiReplyTone = z.enum(['EMPATHETIC', 'FORMAL', 'OBJECTIVE']);
export type AiReplyTone = z.infer<typeof AiReplyTone>;

export const TicketAiReplyDraftRequest = z.object({
  tone: AiReplyTone,
});
export type TicketAiReplyDraftRequest = z.infer<typeof TicketAiReplyDraftRequest>;

export const TicketAiReplyDraftResponse = z.object({
  draft: z.string().max(MESSAGE_MAX_LENGTH),
  moderation: AiModerationResult,
});
export type TicketAiReplyDraftResponse = z.infer<typeof TicketAiReplyDraftResponse>;
