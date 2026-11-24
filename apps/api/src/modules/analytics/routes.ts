import { httpErrors } from '@fastify/sensible';
import { DashboardQuery, DashboardResponse } from '@residencia/contracts';
import { type SQL, and, count, eq, gte, inArray, isNotNull, lte, min, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { type Executor, withCompany } from '../../db';
import { category, satisfactionSurvey, sector, ticket, ticketEvent } from '../../db/schema';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import type { Account } from '../auth/account';

/**
 * Bounds the object by the reporter's scope: INSTALLATION sees the whole company, a SECTOR/FILIAL
 * manager only their own sector, SELF nothing. The verb (REPORT_VIEW) is checked by the route; this
 * bounds what it reaches, the same split the rest of the app uses.
 */
function reportScope(account: Extract<Account, { kind: 'EMPLOYEE' }>): SQL | undefined {
  switch (account.scope) {
    case 'INSTALLATION':
      return undefined;
    case 'SECTOR':
    case 'FILIAL':
      return account.sectorId ? eq(ticket.sectorId, account.sectorId) : sql`false`;
    case 'SELF':
      return sql`false`;
  }
}

/** Conditions on the `ticket` table shared by every dashboard aggregate: the window and the scope. */
function ticketFilter(
  account: Extract<Account, { kind: 'EMPLOYEE' }>,
  query: DashboardQuery,
): (SQL | undefined)[] {
  return [
    query.from ? gte(ticket.createdAt, new Date(query.from)) : undefined,
    query.to ? lte(ticket.createdAt, new Date(query.to)) : undefined,
    reportScope(account),
  ];
}

const AGREEMENT_KINDS = ['AGREEMENT_RECORDED', 'NO_AGREEMENT_RECORDED'] as const;

async function dashboard(
  tx: Executor,
  account: Extract<Account, { kind: 'EMPLOYEE' }>,
  query: DashboardQuery,
): Promise<DashboardResponse> {
  const base = ticketFilter(account, query);
  const where = and(...base);

  const [totalRow] = await tx.select({ value: count() }).from(ticket).where(where);

  const byStatus = await tx
    .select({ status: ticket.status, count: count() })
    .from(ticket)
    .where(where)
    .groupBy(ticket.status);

  const byType = await tx
    .select({ type: ticket.type, count: count() })
    .from(ticket)
    .where(where)
    .groupBy(ticket.type);

  const byCategory = await tx
    .select({ categoryId: ticket.categoryId, categoryName: category.name, count: count() })
    .from(ticket)
    .innerJoin(category, eq(category.id, ticket.categoryId))
    .where(where)
    .groupBy(ticket.categoryId, category.name);

  const bySector = await tx
    .select({ sectorId: ticket.sectorId, sectorName: sector.name, count: count() })
    .from(ticket)
    .leftJoin(sector, eq(sector.id, ticket.sectorId))
    .where(where)
    .groupBy(ticket.sectorId, sector.name);

  const byResolutionPath = await tx
    .select({ resolutionPath: ticket.resolutionPath, count: count() })
    .from(ticket)
    .where(and(isNotNull(ticket.resolutionPath), ...base))
    .groupBy(ticket.resolutionPath);

  // Mean time to first staff reply. A grouped subquery gives each chamado its first REPLIED event;
  // the inner join drops chamados never replied to, so AVG covers only those that were answered.
  const firstReply = tx
    .select({
      ticketId: ticketEvent.ticketId,
      firstReply: min(ticketEvent.occurredAt).as('first_reply'),
    })
    .from(ticketEvent)
    .where(eq(ticketEvent.kind, 'REPLIED'))
    .groupBy(ticketEvent.ticketId)
    .as('fr');
  const [responseRow] = await tx
    .select({
      seconds: sql<
        number | null
      >`AVG(EXTRACT(EPOCH FROM (${firstReply.firstReply} - ${ticket.createdAt})))::float`,
    })
    .from(ticket)
    .innerJoin(firstReply, eq(firstReply.ticketId, ticket.id))
    .where(where);

  const agreementRows = await tx
    .select({ kind: ticketEvent.kind, count: count() })
    .from(ticketEvent)
    .innerJoin(ticket, eq(ticket.id, ticketEvent.ticketId))
    .where(and(inArray(ticketEvent.kind, [...AGREEMENT_KINDS]), ...base))
    .groupBy(ticketEvent.kind);
  const agreed = agreementRows.find((r) => r.kind === 'AGREEMENT_RECORDED')?.count ?? 0;
  const notAgreed = agreementRows.find((r) => r.kind === 'NO_AGREEMENT_RECORDED')?.count ?? 0;
  const agreementDenom = agreed + notAgreed;

  const [satisfactionRow] = await tx
    .select({
      responses: count(),
      average: sql<number | null>`AVG(${satisfactionSurvey.score})::float`,
    })
    .from(satisfactionSurvey)
    .innerJoin(ticket, eq(ticket.id, satisfactionSurvey.ticketId))
    .where(and(eq(satisfactionSurvey.status, 'ANSWERED'), ...base));
  const distribution = await tx
    .select({ score: satisfactionSurvey.score, count: count() })
    .from(satisfactionSurvey)
    .innerJoin(ticket, eq(ticket.id, satisfactionSurvey.ticketId))
    .where(and(eq(satisfactionSurvey.status, 'ANSWERED'), ...base))
    .groupBy(satisfactionSurvey.score)
    .orderBy(satisfactionSurvey.score);

  return {
    total: totalRow?.value ?? 0,
    byStatus,
    byType,
    byCategory,
    bySector,
    byResolutionPath: byResolutionPath.map((r) => ({
      resolutionPath: r.resolutionPath ?? 'OTHER',
      count: r.count,
    })),
    avgResponseTimeSeconds: responseRow?.seconds ?? null,
    agreementRate: agreementDenom === 0 ? null : agreed / agreementDenom,
    satisfaction: {
      responses: satisfactionRow?.responses ?? 0,
      average: satisfactionRow?.average ?? null,
      distribution: distribution.map((r) => ({ score: r.score ?? 0, count: r.count })),
    },
  };
}

export const analyticsRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/api/reports/dashboard',
    {
      config: { access: { permission: 'REPORT_VIEW' } },
      schema: { querystring: DashboardQuery, response: { 200: DashboardResponse } },
    },
    async (request) => {
      const account = accountOf(request);
      // Only staff hold REPORT_VIEW; the gate guarantees this, so it is defensive.
      if (account.kind !== 'EMPLOYEE') throw httpErrors.forbidden('Access denied');
      return withCompany(app.db, companyOf(request).id, (tx) =>
        dashboard(tx, account, request.query),
      );
    },
  );
};
