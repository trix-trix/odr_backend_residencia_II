import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';

import { PageHeading } from '@/components/page-heading';
import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmployeeFormDialog } from '@/features/admin/components/employee-form-dialog';
import { useEmployees, useRoles, useUpdateEmployee } from '@/features/admin/queries';
import { useSession } from '@/features/auth/queries';
import { useSectors } from '@/features/catalog/queries';
import { messageForError } from '@/lib/error-messages';
import { formatDate } from '@/lib/format';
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
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <Link to="/administracao" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          ← Administração
        </Link>
        <PageHeading
          title="Funcionários"
          actions={
            canManage ? <Button onClick={() => openDialog(null)}>Novo funcionário</Button> : null
          }
        />
      </div>

      <form role="search" onSubmit={submitSearch} className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="employee-role">Cargo</Label>
          <NativeSelect
            id="employee-role"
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

        <div className="flex flex-col gap-2">
          <Label htmlFor="employee-sector">Setor</Label>
          <NativeSelect
            id="employee-sector"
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

        <div className="flex flex-col gap-2">
          <Label htmlFor="employee-enabled">Situação</Label>
          <NativeSelect
            id="employee-enabled"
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

        <div className="flex flex-col gap-2">
          <Label htmlFor="employee-search">Buscar</Label>
          <Input
            id="employee-search"
            type="text"
            maxLength={100}
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
          />
        </div>

        <Button type="submit">Buscar</Button>
        <Button type="button" variant="outline" onClick={clearFilters}>
          Limpar filtros
        </Button>
      </form>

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
        onToggle={(employee) =>
          update.mutate({ id: employee.id, body: { enabled: !employee.enabled } })
        }
      />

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

      <EmployeeFormDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
        employee={dialog.employee}
        roles={roles.data ?? []}
        sectors={sectors.data ?? []}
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
  onToggle,
}: {
  employees: readonly EmployeeResponse[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  canManage: boolean;
  togglePending: boolean;
  onEdit: (employee: EmployeeResponse) => void;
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
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Nenhum funcionário encontrado.</EmptyTitle>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {employees.map((employee) => (
        <li
          key={employee.id}
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4"
        >
          <div className="flex flex-col gap-1 text-sm">
            <p className="flex flex-wrap items-center gap-2 font-medium">
              {employee.name}
              {employee.enabled ? null : (
                <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-normal">
                  Desativado
                </span>
              )}
            </p>
            {employee.email ? <p className="text-muted-foreground">{employee.email}</p> : null}
            <p className="text-muted-foreground">{`Cargo: ${employee.roleName}`}</p>
            <p className="text-muted-foreground">
              {employee.sectorName ? `Setor: ${employee.sectorName}` : 'Sem setor'}
            </p>
            <p className="text-muted-foreground">{`Desde ${formatDate(employee.createdAt)}`}</p>
          </div>

          {canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => onEdit(employee)}>
                Editar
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
  );
}
