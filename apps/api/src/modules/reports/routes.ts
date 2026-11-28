import { httpErrors } from '@fastify/sensible';
import { AuditLogPage, AuditLogQuery, TicketsReportQuery } from '@residencia/contracts';
import { type SQL, and, desc, eq, gte, lte, min, ne, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { withCompany } from '../../db';
import { category, sector, ticket, ticketEvent } from '../../db/schema';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import { type Account, can } from '../auth/account';
import { listAuditLogs, recordAuditEvent } from './audit';
import { CSV_EXPORT_MAX_ROWS, type TicketExportRow, serializeTicketsCsv } from './csv';

export interface ReportRoutesOptions {
  /** Override for tests; defaults to CSV_EXPORT_MAX_ROWS (10,000). */
  exportMaxRows?: number;
}

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function resolveSectorFilter(
  account: Extract<Account, { kind: 'EMPLOYEE' }>,
  requestedSectorId: string | undefined,
): { condition: SQL | undefined; effectiveSectorId: string | null } {
  switch (account.scope) {
    case 'INSTALLATION':
      return {
        condition: requestedSectorId ? eq(ticket.sectorId, requestedSectorId) : undefined,
        effectiveSectorId: requestedSectorId ?? null,
      };
    case 'SECTOR':
    case 'FILIAL':
      if (requestedSectorId && requestedSectorId !== account.sectorId) {
        throw httpErrors.forbidden('Access denied for the requested sector');
      }
      return {
        condition: account.sectorId ? eq(ticket.sectorId, account.sectorId) : sql`false`,
        effectiveSectorId: account.sectorId ?? null,
      };
    case 'SELF':
      if (requestedSectorId) {
        throw httpErrors.forbidden('Access denied for the requested sector');
      }
      return {
        condition: sql`false`,
        effectiveSectorId: null,
      };
  }
}

export const reportRoutes: FastifyPluginAsyncZod<ReportRoutesOptions> = async (app, options) => {
  const maxRows = options.exportMaxRows ?? CSV_EXPORT_MAX_ROWS;

  app.get(
    '/api/reports/export',
    {
      config: { access: { permission: 'REPORT_EXPORT' } },
      schema: { querystring: TicketsReportQuery },
    },
    async (request, reply) => {
      const account = accountOf(request);
      if (account.kind !== 'EMPLOYEE') {
        throw httpErrors.forbidden('Access denied');
      }

      const query = request.query;
      if (query.from && query.to && new Date(query.from) > new Date(query.to)) {
        throw httpErrors.badRequest('Invalid date range: from must be before or equal to to');
      }

      const { condition: sectorCondition, effectiveSectorId } = resolveSectorFilter(
        account,
        query.sectorId,
      );
      const canViewDenunciations = can(account, 'DENUNCIATION_VIEW');
      const companyId = companyOf(request).id;

      const csv = await withCompany(app.db, companyId, async (tx) => {
        const where = and(
          query.from ? gte(ticket.createdAt, new Date(query.from)) : undefined,
          query.to ? lte(ticket.createdAt, new Date(query.to)) : undefined,
          query.status ? eq(ticket.status, query.status) : undefined,
          query.type ? eq(ticket.type, query.type) : undefined,
          query.categoryId ? eq(ticket.categoryId, query.categoryId) : undefined,
          sectorCondition,
          canViewDenunciations ? undefined : ne(ticket.type, 'DENUNCIA'),
        );

        const firstReply = tx
          .select({
            ticketId: ticketEvent.ticketId,
            firstReply: min(ticketEvent.occurredAt).as('first_reply'),
          })
          .from(ticketEvent)
          .where(eq(ticketEvent.kind, 'REPLIED'))
          .groupBy(ticketEvent.ticketId)
          .as('fr');

        const rows = await tx
          .select({
            trackingCode: ticket.trackingCode,
            type: ticket.type,
            status: ticket.status,
            priority: ticket.priority,
            categoryName: category.name,
            sectorName: sector.name,
            createdAt: ticket.createdAt,
            firstRespondedAt: firstReply.firstReply,
            resolvedAt: ticket.resolvedAt,
            closedAt: ticket.closedAt,
          })
          .from(ticket)
          .innerJoin(category, eq(category.id, ticket.categoryId))
          .leftJoin(sector, eq(sector.id, ticket.sectorId))
          .leftJoin(firstReply, eq(firstReply.ticketId, ticket.id))
          .where(where)
          .orderBy(desc(ticket.createdAt), desc(ticket.id))
          .limit(maxRows + 1);

        if (rows.length > maxRows) {
          throw httpErrors.badRequest(
            `Export exceeds the maximum of ${maxRows} rows; narrow the date or status filters and try again`,
          );
        }

        const exportRows: TicketExportRow[] = rows.map((row) => ({
          trackingCode: row.trackingCode,
          type: row.type,
          status: row.status,
          priority: row.priority,
          categoryName: row.categoryName,
          sectorName: row.sectorName ?? null,
          createdAt: row.createdAt.toISOString(),
          firstRespondedAt: toIsoOrNull(row.firstRespondedAt),
          resolvedAt: toIsoOrNull(row.resolvedAt),
          closedAt: toIsoOrNull(row.closedAt),
        }));

        await recordAuditEvent(tx, companyId, {
          employeeId: account.id,
          action: 'REPORT_EXPORTED',
          targetType: 'REPORT',
          targetId: null,
          metadata: {
            format: 'CSV',
            rowCount: exportRows.length,
            filters: {
              from: query.from ?? null,
              to: query.to ?? null,
              status: query.status ?? null,
              type: query.type ?? null,
              categoryId: query.categoryId ?? null,
              sectorId: effectiveSectorId,
            },
          },
        });

        return serializeTicketsCsv(exportRows);
      });

      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', 'attachment; filename="relatorio-chamados.csv"')
        .send(csv);
    },
  );

  app.get(
    '/api/admin/audit',
    {
      config: { access: { permission: 'INSTALLATION_CONFIGURE' } },
      schema: { querystring: AuditLogQuery, response: { 200: AuditLogPage } },
    },
    async (request) =>
      withCompany(app.db, companyOf(request).id, (tx) => listAuditLogs(tx, request.query)),
  );
};
