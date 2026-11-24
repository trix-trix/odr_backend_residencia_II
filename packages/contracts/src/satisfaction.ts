// A single satisfaction survey per ticket, offered once the chamado is resolved.
// It does not block closure; see TODO.md for the optionality decision.
import { z } from 'zod';

export const SatisfactionStatus = z.enum(['PENDING', 'ANSWERED']);
export type SatisfactionStatus = z.infer<typeof SatisfactionStatus>;

export const SATISFACTION_SCORE_MIN = 1;
export const SATISFACTION_SCORE_MAX = 5;
export const SATISFACTION_COMMENT_MAX_LENGTH = 2000;

/** The survey as the consumer sees it. `score`/`answeredAt` are null until answered. */
export const SatisfactionResponse = z.object({
  ticketId: z.uuid(),
  status: SatisfactionStatus,
  score: z.number().int().min(SATISFACTION_SCORE_MIN).max(SATISFACTION_SCORE_MAX).nullable(),
  comment: z.string().max(SATISFACTION_COMMENT_MAX_LENGTH).nullable(),
  createdAt: z.iso.datetime(),
  answeredAt: z.iso.datetime().nullable(),
});
export type SatisfactionResponse = z.infer<typeof SatisfactionResponse>;

export const SubmitSatisfactionRequest = z.object({
  score: z.number().int().min(SATISFACTION_SCORE_MIN).max(SATISFACTION_SCORE_MAX),
  comment: z.string().trim().max(SATISFACTION_COMMENT_MAX_LENGTH).optional(),
});
export type SubmitSatisfactionRequest = z.infer<typeof SubmitSatisfactionRequest>;
