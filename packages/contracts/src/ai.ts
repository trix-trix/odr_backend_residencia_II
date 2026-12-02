import { z } from 'zod';

import { RowVersion } from './common';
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

/** The providers a company may bring its own key for. */
export const CompanyAiProvider = z.enum(['openai', 'gemini', 'anthropic']);
export type CompanyAiProvider = z.infer<typeof CompanyAiProvider>;

/** The model suggested for each provider when an administrator leaves it to the default. */
export const AI_DEFAULT_MODELS: Record<CompanyAiProvider, string> = {
  openai: 'gpt-4o-mini',
  gemini: 'gemini-2.5-flash',
  anthropic: 'claude-haiku-4-5',
};

/** The provider's own address, used unless the company switched to a custom one. */
export const AI_OFFICIAL_BASE_URLS: Record<CompanyAiProvider, string> = {
  openai: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com',
  anthropic: 'https://api.anthropic.com',
};

export const AI_MODEL_MAX_LENGTH = 100;
export const AI_API_KEY_MAX_LENGTH = 512;

/**
 * A company's AI settings. The key itself is never returned: `keyConfigured` says one is stored
 * and `keyHint` holds its last four characters. `keyStorageAvailable` is false when the
 * installation has no encryption key, in which case no key can be saved. `version` is null until
 * the company first saves.
 */
export const AdminAiSettingsResponse = z.object({
  enabled: z.boolean(),
  provider: CompanyAiProvider.nullable(),
  model: z.string().nullable(),
  customBaseUrl: z.string().nullable(),
  keyConfigured: z.boolean(),
  keyHint: z.string().nullable(),
  keyStorageAvailable: z.boolean(),
  version: RowVersion.nullable(),
});
export type AdminAiSettingsResponse = z.infer<typeof AdminAiSettingsResponse>;

/**
 * Replaces a company's AI settings. `apiKey` omitted keeps the stored key; it is required when none
 * is stored or the provider changes. `customBaseUrl` null uses the provider's official address; a
 * custom one must be a public HTTPS address (the API refuses private and local ones).
 */
export const UpdateAiSettingsRequest = z.object({
  enabled: z.boolean(),
  provider: CompanyAiProvider,
  model: z
    .string()
    .trim()
    .min(1)
    .max(AI_MODEL_MAX_LENGTH)
    .regex(/^[A-Za-z0-9._:/@-]+$/, 'Use only letters, digits and . _ : / @ -'),
  customBaseUrl: z
    .url({ protocol: /^https$/, error: 'Use an https:// address' })
    .max(500)
    .nullable(),
  apiKey: z
    .string()
    .trim()
    .min(8)
    .max(AI_API_KEY_MAX_LENGTH)
    .regex(/^\S+$/, 'The key cannot contain spaces')
    .optional(),
  version: RowVersion.optional(),
});
export type UpdateAiSettingsRequest = z.infer<typeof UpdateAiSettingsRequest>;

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
