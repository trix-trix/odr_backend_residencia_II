import { useState } from 'react';

import type { RoleDetail } from '@residencia/contracts';

import { MetaLine } from '@/components/meta-line';
import { PageHeader } from '@/components/page-header';
import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { StatusPill } from '@/components/status-pill';
import { SurfaceCard } from '@/components/surface-card';
import { Button } from '@/components/ui/button';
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
    <div className="consumer-stack staff-admin">
      <PageHeader
        backLink={{ to: '/administracao', label: 'Administração' }}
        title="Cargos e permissões"
      />

      <SurfaceCard variant="subtle" role="note" className="text-sm text-muted-foreground">
        Alterar um cargo muda o acesso de todos que o têm. O sistema não deixa a instalação sem
        ninguém que possa configurá-la.
      </SurfaceCard>

      {roles.isPending ? <RolesSkeleton /> : null}

      {roles.isError ? (
        <QueryError
          message={messageForError(
            roles.error,
            'Não foi possível carregar os cargos. Use o botão Tentar de novo.',
          )}
          onRetry={() => void roles.refetch()}
        />
      ) : null}

      {roles.data && roles.data.length === 0 ? (
        <SurfaceCard variant="subtle" padding="none">
          <Empty>
            <EmptyDescription>Nenhum cargo cadastrado.</EmptyDescription>
          </Empty>
        </SurfaceCard>
      ) : null}

      {roles.data && roles.data.length > 0 ? (
        <SurfaceCard padding="none">
          <ul className="staff-admin-list">
            {roles.data.map((role) => (
              <li key={role.id} className="staff-admin-row text-sm">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-heading text-base leading-snug font-medium">{role.name}</h2>
                    {role.systemRole ? <StatusPill tone="info">Cargo do sistema</StatusPill> : null}
                  </div>
                  {role.description ? (
                    <p className="text-muted-foreground">{role.description}</p>
                  ) : null}
                  <MetaLine
                    items={[
                      `Alcance: ${accessScopeLabels[role.scope]}`,
                      role.permissions.length === 1
                        ? '1 permissão'
                        : `${role.permissions.length} permissões`,
                    ]}
                  />
                </div>

                {canEdit ? (
                  <Button variant="outline" size="sm" onClick={() => setEditing(role)}>
                    Editar
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </SurfaceCard>
      ) : null}

      <RoleEditDialog role={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function RolesSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-3">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </SkeletonGroup>
  );
}
