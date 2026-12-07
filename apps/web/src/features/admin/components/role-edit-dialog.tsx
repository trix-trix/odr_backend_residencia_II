import { UpdateRoleRequest } from '@residencia/contracts';
import type { AccessScope, Permission, RoleDetail } from '@residencia/contracts';
import { useId, useState, type FormEvent } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { useUpdateRole, useUpdateRolePermissions } from '@/features/admin/queries';
import {
  groupedPermissions,
  permissionGroups,
  permissionLabel,
} from '@/features/admin/permission-groups';
import { messageForError } from '@/lib/error-messages';
import { accessScopeLabels } from '@/lib/labels';
import { notify } from '@/lib/notify';
import { validate, type FieldErrors } from '@/lib/validate';

export function RoleEditDialog({
  role,
  onClose,
}: {
  role: RoleDetail | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={role !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent showCloseButton={false} className="staff-dialog sm:max-w-xl">
        {role ? <RoleEditForm key={role.id} role={role} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

const scopes = Object.entries(accessScopeLabels) as [AccessScope, string][];

function RoleEditForm({ role, onClose }: { role: RoleDetail; onClose: () => void }) {
  const ids = useId();
  const [name, setName] = useState(role.name);
  const [description, setDescription] = useState(role.description ?? '');
  const [scope, setScope] = useState<AccessScope>(role.scope);
  const [selected, setSelected] = useState<readonly Permission[]>(role.permissions);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const updateRole = useUpdateRole();
  const updatePermissions = useUpdateRolePermissions();
  const busy = updateRole.isPending || updatePermissions.isPending;

  const trimmedName = name.trim();
  const descriptionValue = description.trim() === '' ? null : description.trim();
  const permissions = groupedPermissions.filter((permission) => selected.includes(permission));
  const detailsChanged =
    trimmedName !== role.name || descriptionValue !== role.description || scope !== role.scope;
  const permissionsChanged =
    permissions.length !== role.permissions.length ||
    permissions.some((permission) => !role.permissions.includes(permission));

  function togglePermission(permission: Permission, checked: boolean) {
    setSelected((current) =>
      checked ? [...current, permission] : current.filter((item) => item !== permission),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = { name: trimmedName, description: descriptionValue, scope };
    const result = validate(UpdateRoleRequest, body);
    if (result.errors) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setFormError(null);

    if (!detailsChanged && !permissionsChanged) {
      onClose();
      return;
    }

    // Sequential, and the role first: if the second call fails, the first has already
    // landed and a retry sends only what is still different from the role as reloaded.
    // Each call sends the version it expects, so an edit made elsewhere since the dialog opened
    // is refused (409) instead of overwritten; the first call's result carries the next one.
    try {
      let version = role.version;
      if (detailsChanged) {
        version = (await updateRole.mutateAsync({ id: role.id, body: { ...body, version } }))
          .version;
      }
      if (permissionsChanged) {
        await updatePermissions.mutateAsync({ id: role.id, body: { permissions, version } });
      }
      notify.success('Cargo salvo.');
      onClose();
    } catch (error) {
      setFormError(
        messageForError(
          error,
          'Não foi possível salvar o cargo. Confira os dados e tente de novo.',
        ),
      );
    }
  }

  const nameId = `${ids}-name`;
  const descriptionId = `${ids}-description`;
  const scopeId = `${ids}-scope`;

  return (
    <form onSubmit={(event) => void handleSubmit(event)} noValidate className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Editar cargo</DialogTitle>
      </DialogHeader>

      {formError ? (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}

      {role.systemRole ? (
        <p className="rounded-(--radius-control) border border-(--border-subtle) bg-(--surface-subtle) px-3 py-2 text-sm text-muted-foreground">
          Cargo do sistema: o nome pode mudar, mas ele não pode ser excluído.
        </p>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={nameId}>Nome</Label>
        <Input
          id={nameId}
          value={name}
          required
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${nameId}-error` : undefined}
          onChange={(event) => setName(event.target.value)}
        />
        {errors.name ? (
          <p id={`${nameId}-error`} role="alert" className="text-sm text-destructive">
            {errors.name}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={descriptionId}>Descrição (opcional)</Label>
        <Textarea
          id={descriptionId}
          value={description}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errors.description ? `${descriptionId}-error` : undefined}
          onChange={(event) => setDescription(event.target.value)}
        />
        {errors.description ? (
          <p id={`${descriptionId}-error`} role="alert" className="text-sm text-destructive">
            {errors.description}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={scopeId}>Alcance</Label>
        <NativeSelect
          id={scopeId}
          className="w-full"
          value={scope}
          onChange={(event) => setScope(event.target.value as AccessScope)}
        >
          {scopes.map(([value, label]) => (
            <NativeSelectOption key={value} value={value}>
              {label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm leading-none font-medium">Permissões</legend>
        {permissionGroups.map((group, index) => {
          // Titles hold spaces, which aria-labelledby would read as several ids.
          const groupId = `${ids}-group-${index}`;
          return (
            <div
              key={group.title}
              role="group"
              aria-labelledby={groupId}
              className="flex flex-col gap-2.5 rounded-(--radius-control) border border-(--border-subtle) bg-(--surface-subtle) p-3"
            >
              <p id={groupId} className="text-xs font-semibold text-muted-foreground">
                {group.title}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {group.permissions.map((permission) => {
                  const checkboxId = `${ids}-perm-${permission}`;
                  return (
                    <div key={permission} className="flex items-start gap-2">
                      <Checkbox
                        id={checkboxId}
                        className="mt-0.5"
                        checked={selected.includes(permission)}
                        onCheckedChange={(checked) => togglePermission(permission, checked)}
                      />
                      <Label htmlFor={checkboxId} className="leading-snug font-normal">
                        {permissionLabel(permission)}
                      </Label>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </fieldset>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? 'Salvando…' : 'Salvar'}
        </Button>
      </DialogFooter>
    </form>
  );
}
