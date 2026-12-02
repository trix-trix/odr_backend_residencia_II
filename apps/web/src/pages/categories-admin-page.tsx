import { useId, useState, type FormEvent } from 'react';

import { BackLink } from '@/components/back-link';
import { MetaLine } from '@/components/meta-line';
import { PageHeading } from '@/components/page-heading';
import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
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
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  useAllCategories,
  useCreateCategory,
  useSectors,
  useUpdateCategory,
} from '@/features/catalog/queries';
import { messageForError } from '@/lib/error-messages';
import { toFormFailure, type FormFailure } from '@/lib/form-errors';
import { ticketPriorityLabels } from '@/lib/labels';
import { validate, type FieldErrors } from '@/lib/validate';
import {
  CreateCategoryRequest,
  type CategoryResponse,
  type SectorResponse,
  type TicketPriority,
} from '@residencia/contracts';

export function CategoriesAdminPage() {
  const categories = useAllCategories();
  const sectors = useSectors();
  const toggle = useUpdateCategory();
  // `null` means the dialog is closed; it is unmounted on close, so its state starts fresh.
  const [dialog, setDialog] = useState<{ category: CategoryResponse | null } | null>(null);

  const list = categories.data ?? [];
  const sectorList = sectors.data ?? [];
  const sectorNames = new Map(sectorList.map((sector) => [sector.id, sector.name]));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <BackLink to="/administracao">Administração</BackLink>
        <PageHeading
          title="Categorias"
          actions={<Button onClick={() => setDialog({ category: null })}>Nova categoria</Button>}
        />
      </div>

      {toggle.isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(toggle.error, 'Não foi possível alterar a categoria. Tente de novo.')}
          </AlertDescription>
        </Alert>
      ) : null}

      {categories.isPending ? (
        <SkeletonGroup label="Carregando categorias…" className="flex flex-col gap-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </SkeletonGroup>
      ) : categories.isError ? (
        <QueryError
          message={messageForError(
            categories.error,
            'Não foi possível carregar as categorias. Use o botão Tentar de novo.',
          )}
          onRetry={() => void categories.refetch()}
        />
      ) : list.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Nenhuma categoria cadastrada.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border">
          {list.map((category) => (
            <CategoryItem
              key={category.id}
              category={category}
              sectorName={
                category.defaultSectorId ? sectorNames.get(category.defaultSectorId) : undefined
              }
              toggling={toggle.isPending && toggle.variables?.id === category.id}
              onEdit={() => setDialog({ category })}
              onToggle={() =>
                toggle.mutate({
                  id: category.id,
                  body: { enabled: !category.enabled, version: category.version },
                })
              }
            />
          ))}
        </ul>
      )}

      {dialog ? (
        <CategoryFormDialog
          category={dialog.category}
          sectors={sectorList}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}

function CategoryItem({
  category,
  sectorName,
  toggling,
  onEdit,
  onToggle,
}: {
  category: CategoryResponse;
  sectorName: string | undefined;
  toggling: boolean;
  onEdit: () => void;
  onToggle: () => void;
}) {
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">{category.name}</p>
          {category.enabled ? null : (
            <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              Desativada
            </span>
          )}
        </div>
        {category.description ? (
          <p className="text-sm text-muted-foreground">{category.description}</p>
        ) : null}
        <MetaLine
          items={[
            sectorName ? `Setor padrão: ${sectorName}` : null,
            category.defaultPriority
              ? `Prioridade padrão: ${ticketPriorityLabels[category.defaultPriority]}`
              : null,
          ]}
        />
      </div>
      <div className="flex shrink-0 gap-2">
        <Button variant="outline" size="sm" onClick={onEdit}>
          Editar
        </Button>
        <Button variant="outline" size="sm" disabled={toggling} onClick={onToggle}>
          {category.enabled ? 'Desativar' : 'Ativar'}
        </Button>
      </div>
    </li>
  );
}

interface CategoryForm {
  name: string;
  description: string;
  defaultSectorId: string;
  defaultPriority: TicketPriority | '';
}

function toForm(category: CategoryResponse | null): CategoryForm {
  return {
    name: category?.name ?? '',
    description: category?.description ?? '',
    defaultSectorId: category?.defaultSectorId ?? '',
    defaultPriority: category?.defaultPriority ?? '',
  };
}

function CategoryFormDialog({
  category,
  sectors,
  onClose,
}: {
  category: CategoryResponse | null;
  sectors: SectorResponse[];
  onClose: () => void;
}) {
  const id = useId();
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const [form, setForm] = useState<CategoryForm>(() => toForm(category));
  const [clientErrors, setClientErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<FormFailure | null>(null);
  const busy = create.isPending || update.isPending;

  // A disabled sector stays selectable only while it is the current default, so saving
  // does not silently clear it.
  const sectorOptions = sectors.filter(
    (sector) => sector.enabled || sector.id === form.defaultSectorId,
  );

  const errorFor = (field: string) => clientErrors[field] ?? failure?.fieldErrors[field];

  function setField<K extends keyof CategoryForm>(field: K, value: CategoryForm[K]) {
    setForm((current) => ({ ...current, [field]: value }));
    setClientErrors({});
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validate(CreateCategoryRequest, {
      name: form.name,
      description: form.description.trim() || null,
      defaultSectorId: form.defaultSectorId || null,
      defaultPriority: form.defaultPriority || null,
    });
    if (result.errors) {
      setClientErrors(result.errors);
      return;
    }
    setClientErrors({});
    setFailure(null);
    const options = {
      onSuccess: () => onClose(),
      onError: (error: unknown) =>
        setFailure(
          toFormFailure(
            error,
            'Não foi possível salvar a categoria. Confira os dados e tente de novo.',
          ),
        ),
    };
    if (category) {
      update.mutate(
        { id: category.id, body: { ...result.data, version: category.version } },
        options,
      );
    } else {
      create.mutate(result.data, options);
    }
  }

  const nameError = errorFor('name');
  const descriptionError = errorFor('description');
  const sectorError = errorFor('defaultSectorId');
  const priorityError = errorFor('defaultPriority');

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{category ? 'Editar categoria' : 'Nova categoria'}</DialogTitle>
        </DialogHeader>
        <form noValidate className="flex flex-col gap-4" onSubmit={submit}>
          {failure ? (
            <Alert variant="destructive">
              <AlertDescription>{failure.message}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-name`}>Nome</Label>
            <Input
              id={`${id}-name`}
              maxLength={120}
              value={form.name}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? `${id}-name-error` : undefined}
              onChange={(event) => setField('name', event.target.value)}
            />
            <FieldError id={`${id}-name-error`} message={nameError} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-description`}>Descrição (opcional)</Label>
            <Textarea
              id={`${id}-description`}
              maxLength={255}
              rows={3}
              value={form.description}
              aria-invalid={descriptionError ? true : undefined}
              aria-describedby={descriptionError ? `${id}-description-error` : undefined}
              onChange={(event) => setField('description', event.target.value)}
            />
            <FieldError id={`${id}-description-error`} message={descriptionError} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-sector`}>Setor padrão</Label>
            <NativeSelect
              id={`${id}-sector`}
              className="w-full"
              value={form.defaultSectorId}
              aria-invalid={sectorError ? true : undefined}
              onChange={(event) => setField('defaultSectorId', event.target.value)}
            >
              <NativeSelectOption value="">Nenhum</NativeSelectOption>
              {sectorOptions.map((sector) => (
                <NativeSelectOption key={sector.id} value={sector.id}>
                  {sector.enabled ? sector.name : `${sector.name} (desativado)`}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldError id={`${id}-sector-error`} message={sectorError} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-priority`}>Prioridade padrão</Label>
            <NativeSelect
              id={`${id}-priority`}
              className="w-full"
              value={form.defaultPriority}
              aria-invalid={priorityError ? true : undefined}
              onChange={(event) =>
                setField('defaultPriority', event.target.value as TicketPriority | '')
              }
            >
              <NativeSelectOption value="">Nenhuma</NativeSelectOption>
              {Object.entries(ticketPriorityLabels).map(([value, label]) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldError id={`${id}-priority-error`} message={priorityError} />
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

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}
