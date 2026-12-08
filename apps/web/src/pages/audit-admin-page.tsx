import { useMemo, useState } from 'react';

import { AuditAction, PAGE_SIZE_MAX, type AuditLogEntry } from '@residencia/contracts';

import { MetaLine } from '@/components/meta-line';
import { PageHeader } from '@/components/page-header';
import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { SurfaceCard } from '@/components/surface-card';
import { Button } from '@/components/ui/button';
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { describeAuditTarget } from '@/features/admin/audit-format';
import { useAuditLogs, useEmployees, useRoles } from '@/features/admin/queries';
import { ReportDateFilter } from '@/features/reports/components/report-date-filter';
import { dateInputToRange } from '@/features/reports/format';
import { messageForError } from '@/lib/error-messages';
import { formatDateTime } from '@/lib/format';
import { auditActionLabels } from '@/lib/labels';

export function AuditAdminPage() {
  const [action, setAction] = useState<AuditAction | ''>('');
  const [employeeId, setEmployeeId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const invalidRange = fromDate !== '' && toDate !== '' && fromDate > toDate;
  const range = useMemo(() => dateInputToRange(fromDate, toDate), [fromDate, toDate]);
  const audit = useAuditLogs(
    {
      page,
      ...range,
      action: action === '' ? undefined : action,
      employeeId: employeeId === '' ? undefined : employeeId,
    },
    !invalidRange,
  );
  const employees = useEmployees({ pageSize: PAGE_SIZE_MAX });
  const roles = useRoles();
  const roleNames = useMemo(
    () => new Map((roles.data ?? []).map((role) => [role.id, role.name])),
    [roles.data],
  );
  const pagination = audit.data?.pagination;

  function changeFilter(change: () => void) {
    change();
    setPage(1);
  }

  return (
    <div className="consumer-stack staff-admin">
      <PageHeader
        backLink={{ to: '/administracao', label: 'Administração' }}
        title="Auditoria"
        description="Registro permanente de quem cadastrou ou alterou funcionários e cargos e de quem exportou relatórios. Não pode ser editado nem apagado."
      />

      <ReportDateFilter
        fromDate={fromDate}
        toDate={toDate}
        invalidRange={invalidRange}
        onFromDateChange={(value) => changeFilter(() => setFromDate(value))}
        onToDateChange={(value) => changeFilter(() => setToDate(value))}
        onSelectRange={(from, to) =>
          changeFilter(() => {
            setFromDate(from);
            setToDate(to);
          })
        }
        onClear={() =>
          changeFilter(() => {
            setFromDate('');
            setToDate('');
          })
        }
      />

      <SurfaceCard>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="audit-action">Ação</Label>
            <NativeSelect
              id="audit-action"
              className="w-full"
              value={action}
              onChange={(event) =>
                changeFilter(() => setAction(event.target.value as AuditAction | ''))
              }
            >
              <option value="">Todas</option>
              {AuditAction.options.map((option) => (
                <option key={option} value={option}>
                  {auditActionLabels[option]}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="audit-employee">Responsável</Label>
            <NativeSelect
              id="audit-employee"
              className="w-full"
              value={employeeId}
              onChange={(event) => changeFilter(() => setEmployeeId(event.target.value))}
            >
              <option value="">Todos</option>
              {(employees.data?.data ?? []).map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
      </SurfaceCard>

      {invalidRange ? null : (
        <AuditList
          entries={audit.data?.data ?? []}
          roleNames={roleNames}
          loading={audit.isPending}
          error={
            audit.error
              ? messageForError(
                  audit.error,
                  'Não foi possível carregar a auditoria. Use o botão Tentar de novo.',
                )
              : null
          }
          onRetry={() => void audit.refetch()}
        />
      )}

      {!invalidRange && pagination && pagination.totalPages > 1 ? (
        <nav
          aria-label="Paginação"
          className="flex flex-wrap items-center justify-between gap-2 text-sm"
        >
          <Button
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            Anterior
          </Button>
          <span className="text-muted-foreground tabular-nums">{`Página ${page} de ${pagination.totalPages}`}</span>
          <Button
            variant="outline"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            Próxima
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

function AuditList({
  entries,
  roleNames,
  loading,
  error,
  onRetry,
}: {
  entries: readonly AuditLogEntry[];
  roleNames: ReadonlyMap<string, string>;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  if (loading) {
    return (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </SkeletonGroup>
    );
  }

  if (error) {
    return <QueryError message={error} onRetry={onRetry} />;
  }

  if (entries.length === 0) {
    return (
      <SurfaceCard variant="subtle" padding="none">
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Nenhum registro encontrado.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      </SurfaceCard>
    );
  }

  return (
    <SurfaceCard padding="none">
      <ul className="staff-admin-list">
        {entries.map((entry) => (
          <li
            key={entry.id}
            className="flex min-w-0 flex-col gap-1 px-5 py-4 text-sm wrap-anywhere"
          >
            <p className="font-medium">{auditActionLabels[entry.action]}</p>
            <MetaLine
              items={[
                formatDateTime(entry.createdAt),
                `Por ${entry.employeeName ?? 'funcionário removido'}`,
                describeAuditTarget(entry, roleNames),
              ]}
            />
          </li>
        ))}
      </ul>
    </SurfaceCard>
  );
}
