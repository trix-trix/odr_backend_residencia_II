// Planned: surveys are not modelled in the database yet; the score scale is an open decision.
import { z } from 'zod';

/** Satisfaction surveys belong to a ticket; climate surveys are anonymous and company-wide. */
export const SurveyType = z.enum(['SATISFACTION', 'CLIMATE']);
export type SurveyType = z.infer<typeof SurveyType>;

export const SurveyStatus = z.enum(['DRAFT', 'OPEN', 'CLOSED']);
export type SurveyStatus = z.infer<typeof SurveyStatus>;

export const SurveyAnswerType = z.enum(['SCORE', 'CHOICE', 'TEXT']);
export type SurveyAnswerType = z.infer<typeof SurveyAnswerType>;

export const SURVEY_TEXT_ANSWER_MAX_LENGTH = 2000;
export const SURVEY_MAX_QUESTIONS = 50;

/** A question as shown to whoever answers it. Score bounds are null for other answer types. */
export const SurveyQuestion = z.object({
  id: z.uuid(),
  position: z.number().int().min(1),
  prompt: z.string().max(500),
  answerType: SurveyAnswerType,
  required: z.boolean(),
  scoreMin: z.number().int().nullable(),
  scoreMax: z.number().int().nullable(),
  choices: z.array(z.string()).nullable(),
});
export type SurveyQuestion = z.infer<typeof SurveyQuestion>;

export const SurveyResponse = z.object({
  id: z.uuid(),
  type: SurveyType,
  title: z.string().max(200),
  status: SurveyStatus,
  anonymous: z.boolean(),
  publishedAt: z.iso.datetime().nullable(),
  closedAt: z.iso.datetime().nullable(),
  questions: z.array(SurveyQuestion),
});
export type SurveyResponse = z.infer<typeof SurveyResponse>;

export const SurveyList = z.array(SurveyResponse);
export type SurveyList = z.infer<typeof SurveyList>;

/** A question on a climate survey being created. Score questions need both bounds. */
export const CreateSurveyQuestion = z
  .object({
    prompt: z.string().trim().min(1).max(500),
    answerType: SurveyAnswerType,
    required: z.boolean().default(true),
    scoreMin: z.number().int().optional(),
    scoreMax: z.number().int().optional(),
    choices: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
  })
  .refine(
    (q) =>
      q.answerType !== 'SCORE' ||
      (q.scoreMin !== undefined && q.scoreMax !== undefined && q.scoreMin < q.scoreMax),
    { message: 'A score question needs scoreMin below scoreMax.', path: ['scoreMin'] },
  )
  .refine((q) => q.answerType !== 'CHOICE' || (q.choices?.length ?? 0) >= 2, {
    message: 'A choice question needs at least two choices.',
    path: ['choices'],
  });
export type CreateSurveyQuestion = z.infer<typeof CreateSurveyQuestion>;

// Only climate surveys are created by the company; the satisfaction survey is created with the case.
export const CreateSurveyRequest = z.object({
  title: z.string().trim().min(1).max(200),
  anonymous: z.boolean().default(true),
  questions: z.array(CreateSurveyQuestion).min(1).max(SURVEY_MAX_QUESTIONS),
});
export type CreateSurveyRequest = z.infer<typeof CreateSurveyRequest>;

/** One answer. A choice answer is sent as its option text in `textValue`. */
export const SurveyAnswerItem = z
  .object({
    questionId: z.uuid(),
    numericValue: z.number().int().optional(),
    textValue: z.string().trim().max(SURVEY_TEXT_ANSWER_MAX_LENGTH).optional(),
  })
  .refine((a) => (a.numericValue === undefined) !== (a.textValue === undefined), {
    message: 'Answer with either a number or a text.',
    path: ['textValue'],
  });
export type SurveyAnswerItem = z.infer<typeof SurveyAnswerItem>;

export const SubmitSurveyRequest = z.object({
  items: z.array(SurveyAnswerItem).min(1),
});
export type SubmitSurveyRequest = z.infer<typeof SubmitSurveyRequest>;

/** Confirms the answers were stored. It never identifies who answered, even when not anonymous. */
export const SubmitSurveyResponse = z.object({
  surveyId: z.uuid(),
  status: z.literal('RECORDED'),
  answeredOn: z.iso.date(),
  message: z.string(),
});
export type SubmitSurveyResponse = z.infer<typeof SubmitSurveyResponse>;
