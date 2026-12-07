import { useMemo, useState } from 'react';

import type { DashboardResponse, TicketStatus } from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { PageHeading } from '@/components/page-heading';
import { QueryError } from '@/components/query-error';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/features/auth/queries';
import { exportTicketsCsv } from '@/features/reports/api';
import { BreakdownCard, type BreakdownItem } from '@/features/reports/components/breakdown-card';
import { KpiSummaryGrid } from '@/features/reports/components/kpi-summary-grid';
import { ReportDateFilter } from '@/features/reports/components/report-date-filter';
import { dateInputToRange } from '@/features/reports/format';
import { useDashboardReport } from '@/features/reports/queries';
import { messageForError } from '@/lib/error-messages';
import { resolutionPathLabels, ticketStatusLabels, ticketTypeLabels } from '@/lib/labels';

const STATUS_ORDER: readonly TicketStatus[] = [
  'SUBMITTED',
  'ROUTED',
  'IN_SERVICE',
  'IN_NEGOTIATION',
  'IN_MEDIATION',
  'RESOLVED',
  'CLOSED',
];

const SATISFACTION_SCORES = [1, 2, 3, 4, 5] as const;

function compareByCountDesc(a: BreakdownItem, b: BreakdownItem): number {
  if (b.count !== a.count) return b.count - a.count;
  return a.label.localeCompare(b.label, 'pt-BR');
}

function buildBreakdowns(data: DashboardResponse) {
  const byStatus: BreakdownItem[] = [...data.byStatus]
    .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status))
    .map((row) => ({
      key: row.status,
      label: ticketStatusLabels[row.status],
      count: row.count,
    }));

  const byType: BreakdownItem[] = data.byType
    .map((row) => ({
      key: row.type,
      label: ticketTypeLabels[row.type],
      count: row.count,
    }))
    .sort(compareByCountDesc);

  const byCategory: BreakdownItem[] = data.byCategory
    .map((row) => ({
      key: row.categoryId,
      label: row.categoryName,
      count: row.count,
    }))
    .sort(compareByCountDesc);

  const bySector: BreakdownItem[] = data.bySector
    .map((row) => ({
      key: row.sectorId ?? 'sem-setor',
      label: row.sectorName ?? 'Sem setor',
      count: row.count,
    }))
    .sort(compareByCountDesc);

  const byResolutionPath: BreakdownItem[] = data.byResolutionPath
    .map((row) => ({
      key: row.resolutionPath,
      label: resolutionPathLabels[row.resolutionPath],
      count: row.count,
    }))
    .sort(compareByCountDesc);

  const countsByScore = new Map(
    data.satisfaction.distribution.map((row) => [row.score, row.count]),
  );
  const satisfactionDistribution: BreakdownItem[] = SATISFACTION_SCORES.map((score) => ({
    key: `SCORE_${score}`,
    label: `Nota ${score}`,
    count: countsByScore.get(score) ?? 0,
  }));

  return {
    byStatus,
    byType,
    byCategory,
    bySector,
    byResolutionPath,
    satisfactionDistribution,
  };
}

function ReportsSkeleton() {
  return (
    <SkeletonGroup label="Carregando relatórios…" className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <Card key={index} className="border-border/80 bg-card shadow-sm">
            <CardHeader className="pb-2">
              <Skeleton className="h-4 w-32" />
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-3 w-24" />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid min-w-0 gap-5 xl:grid-cols-2">
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <Card key={index} className="border-border/80 bg-card shadow-sm">
            <CardHeader className="pb-2">
              <Skeleton className="h-5 w-44" />
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-2 w-full" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-2 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    </SkeletonGroup>
  );
}

export function ReportsPage() {
  const session = useSession();
  const account = session.data?.authenticated ? session.data.account : null;

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const invalidRange = fromDate !== '' && toDate !== '' && fromDate > toDate;
  const query = useMemo(() => dateInputToRange(fromDate, toDate), [fromDate, toDate]);
  const report = useDashboardReport(query, !invalidRange);
  const canExport = account?.permissions.includes('REPORT_EXPORT') ?? false;

  async function handleExportCsv() {
    if (invalidRange || exporting) return;
    setExportError(null);
    setExporting(true);
    try {
      const blob = await exportTicketsCsv(query);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'relatorio-chamados.csv';
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setExportError(
        messageForError(error, 'Não foi possível exportar o relatório CSV. Tente novamente.'),
      );
    } finally {
      setExporting(false);
    }
  }

  const description =
    account?.scope === 'INSTALLATION'
      ? 'Indicadores gerais de toda a empresa.'
      : account?.scope === 'SELF'
        ? 'Indicadores disponíveis para o seu escopo.'
        : 'Indicadores restritos ao seu setor.';

  const breakdowns = useMemo(
    () => (report.data ? buildBreakdowns(report.data) : null),
    [report.data],
  );

  return (
    <div className="consumer-stack staff-page">
      <PageHeading
        title="Relatórios"
        className="consumer-page-title"
        description={description}
        actions={
          canExport ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleExportCsv()}
              disabled={exporting || invalidRange}
            >
              {exporting ? 'Exportando…' : 'Exportar CSV'}
            </Button>
          ) : null
        }
      />

      {exportError ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{exportError}</AlertDescription>
        </Alert>
      ) : null}

      <ReportDateFilter
        fromDate={fromDate}
        toDate={toDate}
        invalidRange={invalidRange}
        onFromDateChange={setFromDate}
        onToDateChange={setToDate}
        onSelectRange={(from, to) => {
          setFromDate(from);
          setToDate(to);
        }}
        onClear={() => {
          setFromDate('');
          setToDate('');
        }}
      />

      {invalidRange ? null : report.isPending ? (
        <ReportsSkeleton />
      ) : report.isError ? (
        <QueryError
          message={messageForError(
            report.error,
            'Não foi possível carregar os relatórios. Use o botão Tentar de novo.',
          )}
          onRetry={() => void report.refetch()}
        />
      ) : report.data && breakdowns ? (
        <>
          <KpiSummaryGrid data={report.data} />

          <section
            aria-label="Detalhamento dos indicadores"
            className="grid min-w-0 gap-5 xl:grid-cols-2"
          >
            <BreakdownCard
              title="Chamados por situação"
              items={breakdowns.byStatus}
              empty={report.data.total === 0}
            />
            <BreakdownCard
              title="Chamados por tipo"
              variant="donut"
              items={breakdowns.byType}
              empty={report.data.total === 0}
            />
            <BreakdownCard
              title="Chamados por categoria"
              items={breakdowns.byCategory}
              empty={report.data.total === 0}
            />
            <BreakdownCard
              title="Chamados por setor"
              variant="columns"
              items={breakdowns.bySector}
              empty={report.data.total === 0}
            />
            <BreakdownCard
              title="Caminho de resolução"
              variant="donut"
              items={breakdowns.byResolutionPath}
              empty={report.data.total === 0}
            />
            <BreakdownCard
              title="Distribuição da satisfação"
              variant="columns"
              items={breakdowns.satisfactionDistribution}
              empty={report.data.satisfaction.responses === 0}
            />
          </section>
        </>
      ) : null}
    </div>
  );
}
