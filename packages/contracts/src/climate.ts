// The staff climate survey: company-wide cycles (DRAFT -> OPEN -> CLOSED) that any employee answers
// once, anonymously. Nothing here identifies who answered; results are aggregates only, for closed
// cycles, and only for cuts with at least CLIMATE_SURVEY_MIN_RESPONDENTS answers.
import { z } from 'zod';

import { SurveyStatus } from './surveys';

/** Below this many answers a cut is reported as insufficient data, never as a value. */
export const CLIMATE_SURVEY_MIN_RESPONDENTS = 5;
export const CLIMATE_SCORE_MIN = 1;
export const CLIMATE_SCORE_MAX = 5;
export const CLIMATE_TEXT_MAX_LENGTH = 2000;
export const CLIMATE_TITLE_MAX_LENGTH = 200;
const MAX_ANSWERS = 50;

export const ClimateQuestionType = z.enum(['SCORE', 'TEXT']);
export type ClimateQuestionType = z.infer<typeof ClimateQuestionType>;

/** A score question is answered from CLIMATE_SCORE_MIN to CLIMATE_SCORE_MAX. */
export const ClimateQuestion = z.object({
  id: z.uuid(),
  position: z.number().int().min(1),
  prompt: z.string(),
  answerType: ClimateQuestionType,
  required: z.boolean(),
});
export type ClimateQuestion = z.infer<typeof ClimateQuestion>;

/** A cycle as its managers see it. `respondents` counts people, never says who. */
export const ClimateSurveySummary = z.object({
  id: z.uuid(),
  title: z.string(),
  status: SurveyStatus,
  createdAt: z.iso.datetime(),
  openedAt: z.iso.datetime().nullable(),
  closedAt: z.iso.datetime().nullable(),
  respondents: z.number().int().min(0),
});
export type ClimateSurveySummary = z.infer<typeof ClimateSurveySummary>;

export const ClimateSurveyList = z.array(ClimateSurveySummary);
export type ClimateSurveyList = z.infer<typeof ClimateSurveyList>;

export const CreateClimateSurveyRequest = z.object({
  title: z.string().trim().min(1).max(CLIMATE_TITLE_MAX_LENGTH),
});
export type CreateClimateSurveyRequest = z.infer<typeof CreateClimateSurveyRequest>;

/** The open cycle for the signed-in employee, if any, and whether they already answered it. */
export const CurrentClimateSurvey = z.object({
  survey: z
    .object({ id: z.uuid(), title: z.string(), questions: z.array(ClimateQuestion) })
    .nullable(),
  answered: z.boolean(),
});
export type CurrentClimateSurvey = z.infer<typeof CurrentClimateSurvey>;

/** One answer: a score for a score question, a text for the free-text one. */
export const ClimateAnswerItem = z
  .object({
    questionId: z.uuid(),
    score: z.number().int().min(CLIMATE_SCORE_MIN).max(CLIMATE_SCORE_MAX).optional(),
    text: z.string().trim().max(CLIMATE_TEXT_MAX_LENGTH).optional(),
  })
  .refine((item) => (item.score === undefined) !== (item.text === undefined), {
    message: 'Answer with either a score or a text.',
    path: ['score'],
  });
export type ClimateAnswerItem = z.infer<typeof ClimateAnswerItem>;

export const SubmitClimateSurveyRequest = z.object({
  items: z.array(ClimateAnswerItem).min(1).max(MAX_ANSWERS),
});
export type SubmitClimateSurveyRequest = z.infer<typeof SubmitClimateSurveyRequest>;

/** Confirms the answers were stored. Carries nothing about who answered or when. */
export const SubmitClimateSurveyResponse = z.object({
  surveyId: z.uuid(),
  status: z.literal('RECORDED'),
});
export type SubmitClimateSurveyResponse = z.infer<typeof SubmitClimateSurveyResponse>;

/**
 * Why values are present or not: results exist only for closed cycles (no comparing reads while
 * answers arrive) with at least CLIMATE_SURVEY_MIN_RESPONDENTS respondents.
 */
export const ClimateResultsOutcome = z.enum(['AVAILABLE', 'NOT_CLOSED', 'INSUFFICIENT_DATA']);
export type ClimateResultsOutcome = z.infer<typeof ClimateResultsOutcome>;

/**
 * One question's aggregate. Values are null unless `sufficient`. A score question has an average
 * and one count per score (index 0 is score 1); the free-text question has its comments, sorted.
 */
export const ClimateQuestionResult = ClimateQuestion.omit({ required: true }).extend({
  sufficient: z.boolean(),
  average: z.number().nullable(),
  distribution: z
    .array(z.number().int().min(0))
    .length(CLIMATE_SCORE_MAX - CLIMATE_SCORE_MIN + 1)
    .nullable(),
  comments: z.array(z.string()).nullable(),
});
export type ClimateQuestionResult = z.infer<typeof ClimateQuestionResult>;

export const ClimateSurveyResults = z.object({
  survey: ClimateSurveySummary,
  minimumRespondents: z.number().int(),
  outcome: ClimateResultsOutcome,
  questions: z.array(ClimateQuestionResult),
});
export type ClimateSurveyResults = z.infer<typeof ClimateSurveyResults>;
