import { useState, type FormEvent } from 'react';

import { PageHeader } from '@/components/page-header';
import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { StatusPill } from '@/components/status-pill';
import { SurfaceCard } from '@/components/surface-card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Empty, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useSession } from '@/features/auth/queries';
import { useCreateSector, useSectors, useUpdateSector } from '@/features/catalog/queries';
import { messageForError } from '@/lib/error-messages';
import { notify } from '@/lib/notify';
import { type FieldErrors, validate } from '@/lib/validate';
import { CreateSectorRequest, type SectorResponse } from '@residencia/contracts';

const DESCRIPTION_MAX_LENGTH = 255;

/** `null` is the create form; a sector opens the edit form for that sector. */
type FormTarget = { sector: SectorResponse | null };

export function SectorsAdminPage() {
  const { data: session } = useSession();
  const account = session?.account ?? null;
  const sectors = useSectors();
  const toggle = useUpdateSector();
  const [form, setForm] = useState<FormTarget | null>(null);

  // Mirrors the API's write rules, so no control leads to a refusal.
  const canCreate = account?.kind === 'EMPLOYEE' && account.scope === 'INSTALLATION';
  const canEditSector = (sector: SectorResponse) =>
    account?.kind === 'EMPLOYEE' &&
    (account.scope === 'INSTALLATION' ||
      (account.sectorId != null && account.sectorId === sector.id));

  return (
    <div className="consumer-stack staff-admin">
      <PageHeader
        backLink={{ to: '/administracao', label: 'Administração' }}
        title="Setores"
        actions={
          canCreate ? (
            <Button onClick={() => setForm({ sector: null })}>Novo setor</Button>
          ) : undefined
        }
      />

      {toggle.isError && (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(toggle.error, 'Não foi possível alterar o setor. Tente de novo.')}
          </AlertDescription>
        </Alert>
      )}

      {sectors.isPending && (
        <SkeletonGroup className="flex flex-col gap-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </SkeletonGroup>
      )}

      {sectors.isError && (
        <QueryError
          message={messageForError(
            sectors.error,
            'Não foi possível carregar os setores. Use o botão Tentar de novo.',
          )}
          onRetry={() => void sectors.refetch()}
        />
      )}

      {sectors.isSuccess && sectors.data.length === 0 && (
        <SurfaceCard variant="subtle" padding="none">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>Nenhum setor cadastrado.</EmptyTitle>
            </EmptyHeader>
          </Empty>
        </SurfaceCard>
      )}

      {sectors.isSuccess && sectors.data.length > 0 && (
        <SurfaceCard padding="none">
          <ul className="staff-admin-list">
            {sectors.data.map((sector) => (
              <SectorItem
                key={sector.id}
                sector={sector}
                canEdit={canEditSector(sector)}
                onEdit={() => setForm({ sector })}
                onToggle={() =>
                  toggle.mutate(
                    { id: sector.id, body: { enabled: !sector.enabled, version: sector.version } },
                    {
                      onSuccess: () =>
                        notify.success(sector.enabled ? 'Setor desativado.' : 'Setor ativado.'),
                    },
                  )
                }
              />
            ))}
          </ul>
        </SurfaceCard>
      )}

      {form && <SectorFormDialog sector={form.sector} onClose={() => setForm(null)} />}
    </div>
  );
}

function SectorItem({
  sector,
  canEdit,
  onEdit,
  onToggle,
}: {
  sector: SectorResponse;
  canEdit: boolean;
  onEdit: () => void;
  onToggle: () => void;
}) {
  return (
    <li className="staff-admin-row">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{sector.name}</span>
          <StatusPill tone={sector.enabled ? 'success' : 'neutral'} data-enabled={sector.enabled}>
            {sector.enabled ? 'Ativo' : 'Desativado'}
          </StatusPill>
        </div>
        {sector.description && (
          <p className="text-sm text-muted-foreground">{sector.description}</p>
        )}
      </div>
      {canEdit && (
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onEdit}>
            Editar
          </Button>
          <Button variant="outline" size="sm" onClick={onToggle}>
            {sector.enabled ? 'Desativar' : 'Ativar'}
          </Button>
        </div>
      )}
    </li>
  );
}

/**
 * Mounted only while open, so each opening starts from its own sector's values.
 * The create and update hooks are both called (hooks cannot be conditional);
 * only the one matching `sector` is ever used.
 */
function SectorFormDialog({
  sector,
  onClose,
}: {
  sector: SectorResponse | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(sector?.name ?? '');
  const [description, setDescription] = useState(sector?.description ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const create = useCreateSector();
  const update = useUpdateSector();

  const busy = create.isPending || update.isPending;
  const apiError = create.error ?? update.error;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validate(CreateSectorRequest, { name, description });
    if (result.errors) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    // An empty description is sent as null, so clearing it actually clears it.
    const body = { name: result.data.name, description: result.data.description || null };
    const saved = (message: string) => {
      notify.success(message);
      onClose();
    };
    if (sector) {
      update.mutate(
        { id: sector.id, body: { ...body, version: sector.version } },
        { onSuccess: () => saved('Setor salvo.') },
      );
    } else {
      create.mutate(body, { onSuccess: () => saved('Setor criado.') });
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent showCloseButton={false} className="staff-dialog">
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{sector ? 'Editar setor' : 'Novo setor'}</DialogTitle>
          </DialogHeader>

          {apiError && (
            <Alert variant="destructive">
              <AlertDescription>
                {messageForError(
                  apiError,
                  'Não foi possível salvar o setor. Confira os dados e tente de novo.',
                )}
              </AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sector-name">Nome</Label>
            <Input
              id="sector-name"
              aria-required="true"
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? 'sector-name-error' : undefined}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            {errors.name && (
              <p id="sector-name-error" role="alert" className="text-sm text-destructive">
                {errors.name}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sector-description">Descrição (opcional)</Label>
            <Textarea
              id="sector-description"
              rows={3}
              maxLength={DESCRIPTION_MAX_LENGTH}
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={errors.description ? 'sector-description-error' : undefined}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
            <p className="text-sm text-muted-foreground">
              {`${description.length} de ${DESCRIPTION_MAX_LENGTH} caracteres`}
            </p>
            {errors.description && (
              <p id="sector-description-error" role="alert" className="text-sm text-destructive">
                {errors.description}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Salvando…' : 'Salvar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
