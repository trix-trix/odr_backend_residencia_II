import { useState } from 'react';

import { BackLink } from '@/components/back-link';
import { MetaLine } from '@/components/meta-line';
import { PageHeading } from '@/components/page-heading';
import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuditLogs, useEmployees, useRoles } from '@/features/admin/queries';
import { messageForError } from '@/lib/error-messages';
import { formatDateTime } from '@/lib/format';
import { accessScopeLabels, auditActionLabels } from '@/lib/labels';
import { AccessScope, AuditAction, PAGE_SIZE_MAX, type AuditLogEntry } from '@residencia/contracts';

/** A `yyyy-mm-dd` date input read as the start or the end of that day in local time. */
function dayBoundary(day: string, end: boolean): string | undefined {
  if (day === '') return undefined;
  const date = new Date(`${day}T${end ? '23:59:59.999' : '00:00:00.000'}`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function AuditAdminPage() {
  const [action, setAction] = useState<AuditAction | ''>('');
  const [employeeId, setEmployeeId] = useState('');
  const [fromDay, setFromDay] = useState('');
  const [toDay, setToDay] = useState('');
  const [page, setPage] = useState(1);

  const rangeInverted = fromDay !== '' && toDay !== '' && fromDay > toDay;

  const logs = useAuditLogs({
    page,
    action: action || undefined,
    employeeId: employeeId || undefined,
    from: rangeInverted ? undefined : dayBoundary(fromDay, false),
    to: rangeInverted ? undefined : dayBoundary(toDay, true),
  });
  const employees = useEmployees({ pageSize: PAGE_SIZE_MAX });
  const roles = useRoles();
  const roleNames = new Map((roles.data ?? []).map((role) => [role.id, role.name]));
  const pagination = logs.data?.pagination;
  const entries = logs.data?.data ?? [];
  const filtered = action !== '' || employeeId !== '' || fromDay !== '' || toDay !== '';

  function changeFilter(change: () => void) {
    change();
    setPage(1);
  }

  function clearFilters() {
    setAction('');
    setEmployeeId('');
    setFromDay('');
    setToDay('');
    setPage(1);
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <BackLink to="/administracao">Administração</BackLink>
        <PageHeading
          title="Auditoria"
          description="Registro permanente das alterações de funcionários e cargos e das exportações de relatórios. Nenhum registro pode ser editado ou apagado."
        />
      </div>

      <div role="search" className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="audit-action">Ação</Label>
          <NativeSelect
            id="audit-action"
            value={action}
            onChange={(event) =>
              changeFilter(() => setAction(event.target.value as AuditAction | ''))
            }
          >
            <option value="">Todas</option>
            {AuditAction.options.map((value) => (
              <option key={value} value={value}>
                {auditActionLabels[value]}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="audit-employee">Responsável</Label>
          <NativeSelect
            id="audit-employee"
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

        <div className="flex flex-col gap-2">
          <Label htmlFor="audit-from">De</Label>
          <Input
            id="audit-from"
            type="date"
            value={fromDay}
            aria-invalid={rangeInverted ? true : undefined}
            onChange={(event) => changeFilter(() => setFromDay(event.target.value))}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="audit-to">Até</Label>
          <Input
            id="audit-to"
            type="date"
            value={toDay}
            aria-invalid={rangeInverted ? true : undefined}
            onChange={(event) => changeFilter(() => setToDay(event.target.value))}
          />
        </div>

        {filtered ? (
          <Button type="button" variant="ghost" onClick={clearFilters}>
            Limpar filtros
          </Button>
        ) : null}
      </div>

      {rangeInverted ? (
        <p role="alert" className="text-sm text-destructive">
          A data inicial precisa ser anterior ou igual à final. O período não foi aplicado.
        </p>
      ) : null}

      {logs.isPending ? (
        <SkeletonGroup label="Carregando registros…" className="flex flex-col gap-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </SkeletonGroup>
      ) : logs.isError ? (
        <QueryError
          message={messageForError(
            logs.error,
            'Não foi possível carregar a auditoria. Use o botão Tentar de novo.',
          )}
          onRetry={() => void logs.refetch()}
        />
      ) : entries.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Nenhum registro encontrado.</EmptyTitle>
            {filtered ? (
              <EmptyDescription>
                Ajuste ou limpe os filtros para ver mais registros.
              </EmptyDescription>
            ) : null}
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border">
          {entries.map((entry) => (
            <AuditItem key={entry.id} entry={entry} roleNames={roleNames} />
          ))}
        </ul>
      )}

      {pagination && pagination.totalPages > 1 ? (
        <nav aria-label="Paginação" className="flex items-center justify-between gap-2 text-sm">
          <Button
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            Anterior
          </Button>
          <span>{`Página ${page} de ${pagination.totalPages}`}</span>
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

function AuditItem({
  entry,
  roleNames,
}: {
  entry: AuditLogEntry;
  roleNames: ReadonlyMap<string, string>;
}) {
  return (
    <li className="flex flex-col gap-1 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">{auditActionLabels[entry.action]}</p>
        <time dateTime={entry.createdAt} className="text-sm text-muted-foreground">
          {formatDateTime(entry.createdAt)}
        </time>
      </div>
      <MetaLine
        items={[
          `Por ${entry.employeeName ?? 'funcionário removido'}`,
          ...describeEntry(entry, roleNames),
        ]}
      />
    </li>
  );
}

/**
 * Turns the metadata the API records for each action into short facts. The API writes only
 * whitelisted fields (no CPF, password or key), so nothing here needs hiding.
 */
export function describeEntry(
  entry: AuditLogEntry,
  roleNames: ReadonlyMap<string, string>,
): string[] {
  const { metadata } = entry;
  const facts: string[] = [];
  const name = typeof metadata.name === 'string' ? metadata.name : undefined;

  switch (entry.action) {
    case 'EMPLOYEE_CREATED':
    case 'EMPLOYEE_UPDATED':
      if (name) facts.push(`Funcionário: ${name}`);
      if (typeof metadata.enabled === 'boolean') {
        facts.push(metadata.enabled ? 'Ativo' : 'Desativado');
      }
      break;
    case 'ROLE_UPDATED': {
      facts.push(`Cargo: ${name ?? roleName(entry, roleNames)}`);
      const scope = AccessScope.safeParse(metadata.scope);
      if (scope.success) facts.push(`Alcance: ${accessScopeLabels[scope.data]}`);
      break;
    }
    case 'ROLE_PERMISSIONS_UPDATED': {
      facts.push(`Cargo: ${roleName(entry, roleNames)}`);
      if (Array.isArray(metadata.permissions)) {
        const total = metadata.permissions.length;
        facts.push(total === 1 ? '1 permissão' : `${total} permissões`);
      }
      break;
    }
    case 'REPORT_EXPORTED':
      if (typeof metadata.format === 'string') facts.push(`Formato: ${metadata.format}`);
      if (typeof metadata.rowCount === 'number') {
        facts.push(
          metadata.rowCount === 1
            ? '1 chamado exportado'
            : `${metadata.rowCount} chamados exportados`,
        );
      }
      break;
  }
  return facts;
}

function roleName(entry: AuditLogEntry, roleNames: ReadonlyMap<string, string>): string {
  return (entry.targetId ? roleNames.get(entry.targetId) : undefined) ?? 'cargo';
}
