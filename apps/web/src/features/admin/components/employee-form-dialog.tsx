import { useId, useState, type FormEvent } from 'react';

import {
  CreateEmployeeRequest,
  PASSWORD_MIN_LENGTH,
  UpdateEmployeeRequest,
  type EmployeeResponse,
  type RoleDetail,
  type SectorResponse,
} from '@residencia/contracts';

import { LoadingSpinner } from '@/components/loading';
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
import { toFormFailure } from '@/lib/form-errors';
import { notify } from '@/lib/notify';
import { type FieldErrors, validate } from '@/lib/validate';

import { useCreateEmployee, useUpdateEmployee } from '../queries';

export interface EmployeeFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `null` creates an employee; an employee edits that one. */
  employee: EmployeeResponse | null;
  roles: readonly RoleDetail[];
  sectors: readonly SectorResponse[];
}

const REQUIRED_MESSAGE = 'Preencha este campo.';

function describedBy(...ids: (string | false | undefined)[]): string | undefined {
  return ids.filter(Boolean).join(' ') || undefined;
}

function blankErrors(values: Record<string, string>): FieldErrors {
  const errors: FieldErrors = {};
  for (const [field, value] of Object.entries(values)) {
    if (value === '') errors[field] = REQUIRED_MESSAGE;
  }
  return errors;
}

function FieldMessage({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

export function EmployeeFormDialog({
  open,
  onOpenChange,
  employee,
  roles,
  sectors,
}: EmployeeFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="staff-dialog">
        {/* Mounted only while open, so each opening starts from the employee's current values. */}
        {open && (
          <EmployeeForm
            key={employee?.id ?? 'new'}
            employee={employee}
            roles={roles}
            sectors={sectors}
            onOpenChange={onOpenChange}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EmployeeForm({
  employee,
  roles,
  sectors,
  onOpenChange,
}: Omit<EmployeeFormDialogProps, 'open'>) {
  const id = useId();
  const create = useCreateEmployee();
  const update = useUpdateEmployee();
  const isEdit = employee !== null;
  const pending = isEdit ? update.isPending : create.isPending;

  const [name, setName] = useState(employee?.name ?? '');
  const [cpf, setCpf] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState(employee?.email ?? '');
  const [roleId, setRoleId] = useState(employee?.roleId ?? '');
  const [sectorId, setSectorId] = useState(employee?.sectorId ?? '');
  const [enabled, setEnabled] = useState(employee?.enabled ?? true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  // A disabled sector is offered only to an employee who still holds it, so editing does not drop it.
  const sectorOptions = sectors.filter(
    (sector) => sector.enabled || sector.id === employee?.sectorId,
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    // The mask the user may type is stripped here; the API takes eleven digits only.
    const cpfDigits = cpf.replace(/\D/g, '');

    const createBody = {
      name: trimmedName,
      cpf: cpfDigits,
      password,
      roleId,
      ...(trimmedEmail ? { email: trimmedEmail } : {}),
      ...(sectorId ? { sectorId } : {}),
    };
    const editBody = {
      name: trimmedName,
      email: trimmedEmail || null,
      roleId,
      sectorId: sectorId || null,
      enabled,
    };

    const checked = isEdit
      ? validate(UpdateEmployeeRequest, editBody)
      : validate(CreateEmployeeRequest, createBody);
    const blank = blankErrors(
      isEdit ? { name: trimmedName, roleId } : { name: trimmedName, cpf: cpfDigits, roleId },
    );
    const found: FieldErrors = { ...(checked.errors ?? {}), ...blank };
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    try {
      if (employee) {
        await update.mutateAsync({
          id: employee.id,
          body: { ...editBody, version: employee.version },
        });
      } else {
        await create.mutateAsync(createBody);
      }
    } catch (error) {
      const failure = toFormFailure(
        error,
        'Não foi possível salvar o funcionário. Confira os dados e tente de novo.',
      );
      setFormError(failure.message);
      setErrors(failure.fieldErrors);
      return;
    }
    notify.success(employee ? 'Funcionário salvo.' : 'Funcionário criado.');
    onOpenChange(false);
  }

  const nameErrorId = `${id}-name-error`;
  const cpfErrorId = `${id}-cpf-error`;
  const passwordHelpId = `${id}-password-help`;
  const emailErrorId = `${id}-email-error`;
  const roleErrorId = `${id}-role-error`;
  const sectorErrorId = `${id}-sector-error`;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{isEdit ? 'Editar funcionário' : 'Novo funcionário'}</DialogTitle>
      </DialogHeader>

      <form noValidate onSubmit={(event) => void submit(event)} className="grid gap-4">
        {formError && (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>Nome</Label>
          <Input
            id={`${id}-name`}
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={describedBy(errors.name && nameErrorId)}
          />
          {errors.name && <FieldMessage id={nameErrorId} message={errors.name} />}
        </div>

        {!isEdit && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-cpf`}>CPF</Label>
            <Input
              id={`${id}-cpf`}
              name="cpf"
              inputMode="numeric"
              autoComplete="off"
              value={cpf}
              onChange={(event) => setCpf(event.target.value)}
              aria-invalid={errors.cpf ? true : undefined}
              aria-describedby={describedBy(errors.cpf && cpfErrorId)}
            />
            {errors.cpf && <FieldMessage id={cpfErrorId} message={errors.cpf} />}
          </div>
        )}

        {!isEdit && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-password`}>Senha inicial</Label>
            <Input
              id={`${id}-password`}
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={passwordHelpId}
            />
            <p
              id={passwordHelpId}
              className={
                errors.password ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'
              }
            >
              {errors.password ??
                `Use pelo menos ${PASSWORD_MIN_LENGTH} caracteres. O funcionário entra com o CPF e esta senha e pode trocá-la depois.`}
            </p>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-email`}>E-mail</Label>
          <Input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={describedBy(errors.email && emailErrorId)}
          />
          {errors.email && <FieldMessage id={emailErrorId} message={errors.email} />}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-role`}>Cargo</Label>
          <NativeSelect
            id={`${id}-role`}
            name="roleId"
            className="w-full"
            value={roleId}
            onChange={(event) => setRoleId(event.target.value)}
            aria-invalid={errors.roleId ? true : undefined}
            aria-describedby={describedBy(errors.roleId && roleErrorId)}
          >
            <NativeSelectOption value="">Escolha…</NativeSelectOption>
            {roles.map((role) => (
              <NativeSelectOption key={role.id} value={role.id}>
                {role.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {errors.roleId && <FieldMessage id={roleErrorId} message={errors.roleId} />}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-sector`}>Setor</Label>
          <NativeSelect
            id={`${id}-sector`}
            name="sectorId"
            className="w-full"
            value={sectorId}
            onChange={(event) => setSectorId(event.target.value)}
            aria-invalid={errors.sectorId ? true : undefined}
            aria-describedby={describedBy(errors.sectorId && sectorErrorId)}
          >
            <NativeSelectOption value="">Sem setor</NativeSelectOption>
            {sectorOptions.map((sector) => (
              <NativeSelectOption key={sector.id} value={sector.id}>
                {sector.enabled ? sector.name : `${sector.name} (desativado)`}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {errors.sectorId && <FieldMessage id={sectorErrorId} message={errors.sectorId} />}
        </div>

        {isEdit && (
          <div className="flex items-center gap-2">
            <Checkbox
              id={`${id}-enabled`}
              checked={enabled}
              onCheckedChange={(checked) => setEnabled(checked)}
            />
            <Label htmlFor={`${id}-enabled`}>Acesso ativo</Label>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? (
              <>
                <LoadingSpinner />
                Salvando…
              </>
            ) : (
              'Salvar'
            )}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
