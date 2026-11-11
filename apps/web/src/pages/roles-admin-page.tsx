import { Link } from '@tanstack/react-router';
import { useState } from 'react';

import type { RoleDetail } from '@residencia/contracts';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/features/auth/queries';
import { RoleEditDialog } from '@/features/admin/components/role-edit-dialog';
import { useRoles } from '@/features/admin/queries';
import { messageForError } from '@/lib/error-messages';
import { accessScopeLabels } from '@/lib/labels';
import { hasPermission } from '@/lib/permissions';

export function RolesAdminPage() {
  const { data: session } = useSession();
  const account = session?.account ?? null;
  // The route already requires this permission; the check only hides the edit buttons.
  const canEdit = hasPermission(account, 'STAFF_PERMISSIONS');
  const roles = useRoles();
  const [editing, setEditing] = useState<RoleDetail | null>(null);

  return (
    <div className="flex flex-col gap-8">
      <Link to="/administracao" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
        ← Administração
      </Link>

      <h1 className="font-heading text-2xl font-medium">Cargos e permissões</h1>

      <p role="note" className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">
        Alterar um cargo muda o acesso de todos que o têm. O sistema não deixa a instalação sem
        ninguém que possa configurá-la.
      </p>

      {roles.isPending ? <RolesSkeleton /> : null}

      {roles.isError ? (
        <Alert variant="destructive">
          <AlertDescription>{messageForError(roles.error)}</AlertDescription>
          <Button
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() => void roles.refetch()}
          >
            Tentar de novo
          </Button>
        </Alert>
      ) : null}

      {roles.data && roles.data.length === 0 ? (
        <Empty>
          <EmptyDescription>Nenhum cargo cadastrado.</EmptyDescription>
        </Empty>
      ) : null}

      {roles.data && roles.data.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {roles.data.map((role) => (
            <li
              key={role.id}
              className="flex flex-col gap-3 rounded-xl bg-card p-4 text-sm text-card-foreground ring-1 ring-foreground/10 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading text-base leading-snug font-medium">{role.name}</h2>
                  {role.systemRole ? <Badge variant="secondary">Cargo do sistema</Badge> : null}
                </div>
                {role.description ? (
                  <p className="text-muted-foreground">{role.description}</p>
                ) : null}
                <p className="text-muted-foreground">{`Alcance: ${accessScopeLabels[role.scope]}`}</p>
                <p className="text-muted-foreground">
                  {role.permissions.length === 1
                    ? '1 permissão'
                    : `${role.permissions.length} permissões`}
                </p>
              </div>

              {canEdit ? (
                <Button variant="outline" size="sm" onClick={() => setEditing(role)}>
                  Editar
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <RoleEditDialog role={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function RolesSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
