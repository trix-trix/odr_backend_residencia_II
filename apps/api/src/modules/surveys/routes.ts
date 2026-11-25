import { httpErrors } from '@fastify/sensible';
import { IdParam, SatisfactionResponse, SubmitSatisfactionRequest } from '@residencia/contracts';
import { and, eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { withCompany } from '../../db';
import { type SatisfactionSurvey, satisfactionSurvey } from '../../db/schema';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import { readable } from '../tickets/routes';

const response = (row: SatisfactionSurvey) => ({
  ticketId: row.ticketId,
  status: row.status,
  score: row.score,
  comment: row.comment,
  createdAt: row.createdAt.toISOString(),
  answeredAt: row.answeredAt?.toISOString() ?? null,
});

/**
 * The satisfaction survey for a chamado. Created PENDING when the chamado is resolved
 * (modules/tickets/actions.ts), read by whoever may read the chamado, and answered once by its
 * consumer. Answering does not close the chamado (see TODO.md).
 */
export const surveyRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/api/tickets/:id/satisfaction',
    { schema: { params: IdParam, response: { 200: SatisfactionResponse } } },
    async (request) =>
      withCompany(app.db, companyOf(request).id, async (tx) => {
        // Reading the chamado (404 otherwise) is the access check; the survey follows the chamado.
        const ticket = await readable(tx, request.params.id, accountOf(request));
        const [survey] = await tx
          .select()
          .from(satisfactionSurvey)
          .where(eq(satisfactionSurvey.ticketId, ticket.ticket.id));
        if (!survey) throw httpErrors.notFound('Survey not found');
        return response(survey);
      }),
  );

  app.post(
    '/api/tickets/:id/satisfaction',
    {
      config: { access: { permission: 'SURVEY_RESPOND' } },
      schema: {
        params: IdParam,
        body: SubmitSatisfactionRequest,
        response: { 200: SatisfactionResponse },
      },
    },
    async (request) =>
      withCompany(app.db, companyOf(request).id, async (tx) => {
        const account = accountOf(request);
        // readable already limits a consumer to their own chamado; only the consumer may answer.
        const ticket = (await readable(tx, request.params.id, account)).ticket;
        if (account.kind !== 'CONSUMER') {
          throw httpErrors.forbidden('Only the consumer may answer the survey');
        }
        if (ticket.status !== 'RESOLVED' && ticket.status !== 'CLOSED') {
          throw httpErrors.conflict('The survey opens once the chamado is resolved');
        }
        const [survey] = await tx
          .select()
          .from(satisfactionSurvey)
          .where(eq(satisfactionSurvey.ticketId, ticket.id))
          .for('update');
        if (!survey) throw httpErrors.notFound('Survey not found');
        if (survey.status === 'ANSWERED') throw httpErrors.conflict('Survey already answered');
        const [updated] = await tx
          .update(satisfactionSurvey)
          .set({
            status: 'ANSWERED',
            score: request.body.score,
            comment: request.body.comment ?? null,
            answeredAt: new Date(),
            version: survey.version + 1,
          })
          .where(
            and(
              eq(satisfactionSurvey.id, survey.id),
              eq(satisfactionSurvey.version, survey.version),
            ),
          )
          .returning();
        if (!updated) throw httpErrors.conflict('Survey changed; reload and try again');
        return response(updated);
      }),
  );
};
