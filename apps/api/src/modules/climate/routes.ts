import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import {
  CLIMATE_SURVEY_MIN_RESPONDENTS,
  type AuditAction,
  type ClimateQuestionType,
  ClimateSurveyList,
  ClimateSurveyResults,
  ClimateSurveySummary,
  CreateClimateSurveyRequest,
  CurrentClimateSurvey,
  IdParam,
  SubmitClimateSurveyRequest,
  SubmitClimateSurveyResponse,
} from '@residencia/contracts';
import { and, asc, count, desc, eq, isNotNull } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { type Transaction, isUniqueViolation, withCompany } from '../../db';
import {
  type ClimateSurvey,
  climateSurvey,
  climateSurveyAnswer,
  climateSurveyParticipation,
  climateSurveyQuestion,
} from '../../db/schema';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import { recordAuditEvent } from '../reports/audit';
import { checkAnswers, outcomeOf, questionResults } from './answers';

/** What every cycle asks, copied into it at creation: five 1–5 statements and one free text. */
export const DEFAULT_CLIMATE_QUESTIONS: readonly {
  prompt: string;
  answerType: ClimateQuestionType;
  required: boolean;
}[] = [
  ...[
    'Minha liderança me apoia e me dá retorno claro sobre o meu trabalho.',
    'Minha carga de trabalho é adequada ao tempo que tenho para realizá-la.',
    'A comunicação entre as equipes e com a gestão é clara.',
    'Sinto que pertenço à equipe e que meu trabalho é valorizado.',
    'Eu recomendaria esta empresa como um bom lugar para trabalhar.',
  ].map((prompt) => ({ prompt, answerType: 'SCORE' as const, required: true })),
  { prompt: 'Quer deixar um comentário ou uma sugestão?', answerType: 'TEXT', required: false },
];

const MANAGE = { access: { permission: 'CLIMATE_SURVEY_MANAGE' } } as const;

const summary = (row: ClimateSurvey, respondents: number): ClimateSurveySummary => ({
  id: row.id,
  title: row.title,
  status: row.status,
  createdAt: row.createdAt.toISOString(),
  openedAt: row.openedAt?.toISOString() ?? null,
  closedAt: row.closedAt?.toISOString() ?? null,
  respondents,
});

export async function respondentsOf(tx: Transaction, surveyId: string): Promise<number> {
  const [row] = await tx
    .select({ value: count() })
    .from(climateSurveyParticipation)
    .where(eq(climateSurveyParticipation.surveyId, surveyId));
  return row?.value ?? 0;
}

/** The cycle, locked; 404 when it does not exist or belongs to another company (RLS). */
export async function lockedSurvey(
  tx: Transaction,
  id: string,
  mode: 'update' | 'share',
): Promise<ClimateSurvey> {
  const [row] = await tx.select().from(climateSurvey).where(eq(climateSurvey.id, id)).for(mode);
  if (!row) throw httpErrors.notFound('Climate survey not found');
  return row;
}

// Management actions only: a submission is never audited, so the trail cannot say who answered.
const audit = (
  tx: Transaction,
  companyId: string,
  employeeId: string,
  action: AuditAction,
  row: ClimateSurvey,
) =>
  recordAuditEvent(tx, companyId, {
    employeeId,
    action,
    targetType: 'climate_survey',
    targetId: row.id,
    metadata: { title: row.title },
  });

export const questionsOf = (tx: Transaction, surveyId: string) =>
  tx
    .select()
    .from(climateSurveyQuestion)
    .where(eq(climateSurveyQuestion.surveyId, surveyId))
    .orderBy(asc(climateSurveyQuestion.position));

const hasAnswered = async (tx: Transaction, surveyId: string, employeeId: string) =>
  (
    await tx
      .select({ id: climateSurveyParticipation.id })
      .from(climateSurveyParticipation)
      .where(
        and(
          eq(climateSurveyParticipation.surveyId, surveyId),
          eq(climateSurveyParticipation.employeeId, employeeId),
        ),
      )
  ).length > 0;

/** Any signed-in employee answers, whatever the role; consumers never do. */
function employeeOf(request: FastifyRequest) {
  const account = accountOf(request);
  if (account.kind !== 'EMPLOYEE') {
    throw httpErrors.forbidden('Only staff answer the climate survey');
  }
  return account;
}

const alreadyAnswered = () => httpErrors.conflict('You already answered this climate survey');

export const climateSurveyRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/api/climate-surveys/current',
    { schema: { response: { 200: CurrentClimateSurvey } } },
    async (request) => {
      const account = employeeOf(request);
      return withCompany(app.db, companyOf(request).id, async (tx) => {
        const [open] = await tx
          .select()
          .from(climateSurvey)
          .where(eq(climateSurvey.status, 'OPEN'));
        if (!open) return { survey: null, answered: false };
        const questions = await questionsOf(tx, open.id);
        return {
          survey: {
            id: open.id,
            title: open.title,
            questions: questions.map(({ id, position, prompt, answerType, required }) => ({
              id,
              position,
              prompt,
              answerType,
              required,
            })),
          },
          answered: await hasAnswered(tx, open.id, account.id),
        };
      });
    },
  );

  // Anonymity rule: this handler writes the answers (cycle, question, value) and a participation
  // row (cycle, employee) and nothing else: no log line, audit entry, notification or counter that
  // names the employee. Both rows share this transaction, so neither exists without the other.
  app.post(
    '/api/climate-surveys/:id/responses',
    {
      schema: {
        params: IdParam,
        body: SubmitClimateSurveyRequest,
        response: { 201: SubmitClimateSurveyResponse },
      },
    },
    async (request, reply) => {
      const account = employeeOf(request);
      const companyId = companyOf(request).id;
      await withCompany(app.db, companyId, async (tx) => {
        // FOR SHARE: a close waits for this submission; one already closing makes it wait, then 409.
        const survey = await lockedSurvey(tx, request.params.id, 'share');
        if (survey.status !== 'OPEN') {
          throw httpErrors.conflict('This climate survey is not open');
        }
        if (await hasAnswered(tx, survey.id, account.id)) throw alreadyAnswered();
        const checked = checkAnswers(await questionsOf(tx, survey.id), request.body.items);
        if (!checked.ok) {
          throw httpErrors.createError(400, 'The answers do not match the survey', {
            fieldErrors: checked.fieldErrors,
          });
        }
        // Answers before participation: a duplicate that got past the check above fails on the
        // participation's unique key below, and the rollback takes its answers with it.
        await tx.insert(climateSurveyAnswer).values(
          checked.rows.map((row) => ({
            id: randomUUID(),
            version: 0,
            companyId,
            surveyId: survey.id,
            ...row,
          })),
        );
        try {
          await tx.insert(climateSurveyParticipation).values({
            id: randomUUID(),
            version: 0,
            companyId,
            surveyId: survey.id,
            employeeId: account.id,
          });
        } catch (error) {
          if (isUniqueViolation(error, 'climate_survey_participation_unique')) {
            throw alreadyAnswered();
          }
          throw error;
        }
      });
      return reply.code(201).send({ surveyId: request.params.id, status: 'RECORDED' as const });
    },
  );

  app.get(
    '/api/climate-surveys',
    { config: MANAGE, schema: { response: { 200: ClimateSurveyList } } },
    async (request) =>
      withCompany(app.db, companyOf(request).id, async (tx) => {
        const rows = await tx
          .select({ survey: climateSurvey, respondents: count(climateSurveyParticipation.id) })
          .from(climateSurvey)
          .leftJoin(
            climateSurveyParticipation,
            eq(climateSurveyParticipation.surveyId, climateSurvey.id),
          )
          .groupBy(climateSurvey.id)
          .orderBy(desc(climateSurvey.createdAt), desc(climateSurvey.id));
        return rows.map((row) => summary(row.survey, row.respondents));
      }),
  );

  app.post(
    '/api/climate-surveys',
    {
      config: MANAGE,
      schema: { body: CreateClimateSurveyRequest, response: { 201: ClimateSurveySummary } },
    },
    async (request, reply) => {
      const companyId = companyOf(request).id;
      const created = await withCompany(app.db, companyId, async (tx) => {
        const [row] = await tx
          .insert(climateSurvey)
          .values({
            id: randomUUID(),
            version: 0,
            companyId,
            title: request.body.title,
            status: 'DRAFT',
            createdAt: new Date(),
          })
          .returning();
        if (!row) throw new Error('Climate survey insert returned nothing');
        await tx.insert(climateSurveyQuestion).values(
          DEFAULT_CLIMATE_QUESTIONS.map((question, index) => ({
            id: randomUUID(),
            version: 0,
            companyId,
            surveyId: row.id,
            position: index + 1,
            ...question,
          })),
        );
        await audit(tx, companyId, accountOf(request).id, 'CLIMATE_SURVEY_CREATED', row);
        return row;
      });
      return reply.code(201).send(summary(created, 0));
    },
  );

  for (const [verb, from, to, action] of [
    ['open', 'DRAFT', 'OPEN', 'CLIMATE_SURVEY_OPENED'],
    ['close', 'OPEN', 'CLOSED', 'CLIMATE_SURVEY_CLOSED'],
  ] as const) {
    app.post(
      `/api/climate-surveys/:id/${verb}`,
      { config: MANAGE, schema: { params: IdParam, response: { 200: ClimateSurveySummary } } },
      async (request) => {
        const companyId = companyOf(request).id;
        return withCompany(app.db, companyId, async (tx) => {
          // FOR UPDATE: a close waits for submissions in flight, which hold the row FOR SHARE.
          const survey = await lockedSurvey(tx, request.params.id, 'update');
          if (survey.status !== from) {
            throw httpErrors.conflict(`Only a ${from.toLowerCase()} cycle can be ${verb}ed`);
          }
          const now = new Date();
          let updated: ClimateSurvey | undefined;
          try {
            [updated] = await tx
              .update(climateSurvey)
              .set({
                status: to,
                version: survey.version + 1,
                ...(to === 'OPEN' ? { openedAt: now } : { closedAt: now }),
              })
              .where(
                and(eq(climateSurvey.id, survey.id), eq(climateSurvey.version, survey.version)),
              )
              .returning();
          } catch (error) {
            if (isUniqueViolation(error, 'climate_survey_one_open_per_company')) {
              throw httpErrors.conflict('Another climate survey is already open');
            }
            throw error;
          }
          if (!updated) throw httpErrors.conflict('Climate survey changed; reload and try again');
          await audit(tx, companyId, accountOf(request).id, action, updated);
          return summary(updated, await respondentsOf(tx, survey.id));
        });
      },
    );
  }

  app.get(
    '/api/climate-surveys/:id/results',
    { config: MANAGE, schema: { params: IdParam, response: { 200: ClimateSurveyResults } } },
    async (request) =>
      withCompany(app.db, companyOf(request).id, async (tx) => {
        const [survey] = await tx
          .select()
          .from(climateSurvey)
          .where(eq(climateSurvey.id, request.params.id));
        if (!survey) throw httpErrors.notFound('Climate survey not found');
        const respondents = await respondentsOf(tx, survey.id);
        const outcome = outcomeOf(survey.status, respondents);
        // No value is read unless it may be shown.
        const available = outcome === 'AVAILABLE';
        const scoreCounts = available
          ? await tx
              .select({
                questionId: climateSurveyAnswer.questionId,
                score: climateSurveyAnswer.score,
                count: count(),
              })
              .from(climateSurveyAnswer)
              .where(
                and(
                  eq(climateSurveyAnswer.surveyId, survey.id),
                  isNotNull(climateSurveyAnswer.score),
                ),
              )
              .groupBy(climateSurveyAnswer.questionId, climateSurveyAnswer.score)
          : [];
        const comments = available
          ? await tx
              .select({
                questionId: climateSurveyAnswer.questionId,
                text: climateSurveyAnswer.text,
              })
              .from(climateSurveyAnswer)
              .where(
                and(
                  eq(climateSurveyAnswer.surveyId, survey.id),
                  isNotNull(climateSurveyAnswer.text),
                ),
              )
          : [];
        return {
          survey: summary(survey, respondents),
          minimumRespondents: CLIMATE_SURVEY_MIN_RESPONDENTS,
          outcome,
          questions: questionResults(
            await questionsOf(tx, survey.id),
            scoreCounts.flatMap(({ questionId, score, count }) =>
              score === null ? [] : [{ questionId, score, count }],
            ),
            comments.flatMap(({ questionId, text }) =>
              text === null ? [] : [{ questionId, text }],
            ),
          ),
        };
      }),
  );
};
