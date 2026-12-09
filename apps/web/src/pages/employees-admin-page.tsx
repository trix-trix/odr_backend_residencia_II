import { useState, type FormEvent } from 'react';

import { MetaLine } from '@/components/meta-line';
import { PageHeader } from '@/components/page-header';
import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { StatusPill } from '@/components/status-pill';
import { SurfaceCard } from '@/components/surface-card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmployeeFormDialog } from '@/features/admin/components/employee-form-dialog';
import { EmployeePasswordDialog } from '@/features/admin/components/employee-password-dialog';
import { useEmployees, useRoles, useUpdateEmployee } from '@/features/admin/queries';
import { useSession } from '@/features/auth/queries';
import { useSectors } from '@/features/catalog/queries';
import { messageForError } from '@/lib/error-messages';
import { formatDate } from '@/lib/format';
import { notify } from '@/lib/notify';
import { hasPermission } from '@/lib/permissions';
import type { EmployeeResponse } from '@residencia/contracts';

type EnabledFilter = '' | 'true' | 'false';

type DialogState = { open: boolean; employee: EmployeeResponse | null };

export function EmployeesAdminPage() {
  const { data: session } = useSession();
  const account = session?.account ?? null;
  const canManage = hasPermission(account, 'STAFF_MANAGE');

  const [roleId, setRoleId] = useState('');
  const [sectorId, setSectorId] = useState('');
  const [enabled, setEnabled] = useState<EnabledFilter>('');
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState<string>();
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<DialogState>({ open: false, employee: null });
  const [passwordFor, setPasswordFor] = useState<EmployeeResponse | null>(null);

  const employees = useEmployees({
    page,
    roleId: roleId || undefined,
    sectorId: sectorId || undefined,
    enabled: enabled === '' ? undefined : enabled === 'true',
    q: search,
  });
  const roles = useRoles();
  const sectors = useSectors();
  const update = useUpdateEmployee();
  const pagination = employees.data?.pagination;

  function changeFilter(change: () => void) {
    change();
    setPage(1);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = searchText.trim();
    setSearch(text === '' ? undefined : text);
    setPage(1);
  }

  function clearFilters() {
    setRoleId('');
    setSectorId('');
    setEnabled('');
    setSearchText('');
    setSearch(undefined);
    setPage(1);
  }

  function openDialog(employee: EmployeeResponse | null) {
    setDialog({ open: true, employee });
  }

  return (
    <div className="consumer-stack staff-admin">
      <PageHeader
        backLink={{ to: '/administracao', label: 'Administração' }}
        title="Funcionários"
        actions={
          canManage ? <Button onClick={() => openDialog(null)}>Novo funcionário</Button> : null
        }
      />

      <SurfaceCard>
        <form
          role="search"
          onSubmit={submitSearch}
          className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,11rem)_minmax(0,11rem)_minmax(0,10rem)_minmax(0,1fr)_auto]"
        >
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="employee-role">Cargo</Label>
            <NativeSelect
              id="employee-role"
              className="w-full"
              value={roleId}
              onChange={(event) => changeFilter(() => setRoleId(event.target.value))}
            >
              <option value="">Todos</option>
              {(roles.data ?? []).map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="employee-sector">Setor</Label>
            <NativeSelect
              id="employee-sector"
              className="w-full"
              value={sectorId}
              onChange={(event) => changeFilter(() => setSectorId(event.target.value))}
            >
              <option value="">Todos</option>
              {(sectors.data ?? []).map((sector) => (
                <option key={sector.id} value={sector.id}>
                  {sector.name}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="employee-enabled">Situação</Label>
            <NativeSelect
              id="employee-enabled"
              className="w-full"
              value={enabled}
              onChange={(event) =>
                changeFilter(() => setEnabled(event.target.value as EnabledFilter))
              }
            >
              <option value="">Todos</option>
              <option value="true">Ativos</option>
              <option value="false">Desativados</option>
            </NativeSelect>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="employee-search">Buscar</Label>
            <Input
              id="employee-search"
              type="text"
              maxLength={100}
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
          </div>

          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-1">
            <Button type="submit">Buscar</Button>
            <Button type="button" variant="ghost" onClick={clearFilters}>
              Limpar filtros
            </Button>
          </div>
        </form>
      </SurfaceCard>

      {update.error ? (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(
              update.error,
              'Não foi possível atualizar o funcionário. Tente de novo.',
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      <EmployeeList
        employees={employees.data?.data ?? []}
        loading={employees.isPending}
        error={
          employees.error
            ? messageForError(
                employees.error,
                'Não foi possível carregar os funcionários. Use o botão Tentar de novo.',
              )
            : null
        }
        onRetry={() => void employees.refetch()}
        canManage={canManage}
        togglePending={update.isPending}
        onEdit={(employee) => openDialog(employee)}
        onSetPassword={setPasswordFor}
        onToggle={(employee) =>
          update.mutate(
            { id: employee.id, body: { enabled: !employee.enabled, version: employee.version } },
            {
              onSuccess: () =>
                notify.success(
                  employee.enabled ? 'Funcionário desativado.' : 'Funcionário ativado.',
                ),
            },
          )
        }
      />

      {pagination && pagination.totalPages > 1 ? (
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

      <EmployeeFormDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
        employee={dialog.employee}
        roles={roles.data ?? []}
        sectors={sectors.data ?? []}
      />
      <EmployeePasswordDialog
        employee={passwordFor}
        onOpenChange={(open) => {
          if (!open) setPasswordFor(null);
        }}
      />
    </div>
  );
}

function EmployeeList({
  employees,
  loading,
  error,
  onRetry,
  canManage,
  togglePending,
  onEdit,
  onSetPassword,
  onToggle,
}: {
  employees: readonly EmployeeResponse[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  canManage: boolean;
  togglePending: boolean;
  onEdit: (employee: EmployeeResponse) => void;
  onSetPassword: (employee: EmployeeResponse) => void;
  onToggle: (employee: EmployeeResponse) => void;
}) {
  if (loading) {
    return (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </SkeletonGroup>
    );
  }

  if (error) {
    return <QueryError message={error} onRetry={onRetry} />;
  }

  if (employees.length === 0) {
    return (
      <SurfaceCard variant="subtle" padding="none">
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Nenhum funcionário encontrado.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      </SurfaceCard>
    );
  }

  return (
    <SurfaceCard padding="none">
      <ul className="staff-admin-list">
        {employees.map((employee) => (
          <li key={employee.id} className="staff-admin-row">
            <div className="flex min-w-0 flex-col gap-1 text-sm">
              <p className="flex flex-wrap items-center gap-2 font-medium">
                {employee.name}
                <StatusPill
                  tone={employee.enabled ? 'success' : 'neutral'}
                  data-enabled={employee.enabled}
                >
                  {employee.enabled ? 'Ativo' : 'Desativado'}
                </StatusPill>
              </p>
              <MetaLine
                items={[
                  `Cargo: ${employee.roleName}`,
                  employee.sectorName ? `Setor: ${employee.sectorName}` : 'Sem setor',
                  employee.email,
                  `Desde ${formatDate(employee.createdAt)}`,
                ]}
              />
            </div>

            {canManage ? (
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => onEdit(employee)}>
                  Editar
                </Button>
                <Button variant="outline" size="sm" onClick={() => onSetPassword(employee)}>
                  Definir senha
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={togglePending}
                  onClick={() => onToggle(employee)}
                >
                  {employee.enabled ? 'Desativar' : 'Ativar'}
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </SurfaceCard>
  );
}
