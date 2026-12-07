import { Link } from '@tanstack/react-router';
import { MessageSquareReplyIcon, HandshakeIcon, StarIcon } from 'lucide-react';
import { TicketStatus } from '@residencia/contracts';

import { MetricCard } from '@/components/metric-card';
import { QueryError } from '@/components/query-error';
import { SectionHeader } from '@/components/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { BreakdownCard } from '@/features/reports/components/breakdown-card';
import {
  formatDuration,
  formatPercent,
  formatSatisfactionResponses,
  formatSatisfactionScore,
} from '@/features/reports/format';
import { useDashboardReport } from '@/features/reports/queries';
import { messageForError } from '@/lib/error-messages';
import { ticketStatusLabels } from '@/lib/labels';

/**
 * The report dashboard for the whole period, scoped by the API to the account's own scope.
 * Render it only for accounts with REPORT_VIEW: mounting it calls the reports endpoint.
 */
export function ManagementInsights() {
  // Same query key as the reports page without dates, so the two share the cache.
  const report = useDashboardReport({});
  const data = report.data;
  const statusOrder = TicketStatus.options;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="management-insights">
      <SectionHeader
        title="Visão analítica"
        titleId="management-insights"
        description="Todo o período, dentro do escopo do seu perfil."
        action={
          <Link to="/relatorios" className="consumer-text-link">
            Ver relatórios
          </Link>
        }
      />
      {report.isError ? (
        <QueryError
          message={messageForError(report.error, 'Não foi possível carregar os indicadores.')}
          onRetry={() => void report.refetch()}
        />
      ) : (
        <div className="staff-insights-grid">
          <div className="staff-insights-kpis">
            <MetricCard
              label="Tempo médio de 1ª resposta"
              icon={MessageSquareReplyIcon}
              tone="info"
              loading={!data}
              value={data ? formatDuration(data.avgResponseTimeSeconds) : ''}
            />
            <MetricCard
              label="Taxa de acordo"
              icon={HandshakeIcon}
              tone="mediation"
              loading={!data}
              value={data ? formatPercent(data.agreementRate) : ''}
            />
            <MetricCard
              label="Satisfação média"
              icon={StarIcon}
              tone="warn"
              loading={!data}
              value={data ? formatSatisfactionScore(data.satisfaction.average) : ''}
              caption={data ? formatSatisfactionResponses(data.satisfaction.responses) : ' '}
            />
          </div>
          {data ? (
            <BreakdownCard
              title="Chamados por situação"
              items={[...data.byStatus]
                .sort((a, b) => statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status))
                .map((row) => ({
                  key: row.status,
                  label: ticketStatusLabels[row.status],
                  count: row.count,
                }))}
            />
          ) : (
            <Skeleton className="h-48" />
          )}
        </div>
      )}
    </section>
  );
}
