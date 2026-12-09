import { useId, useState, type FormEvent } from 'react';

import {
  PASSWORD_MIN_LENGTH,
  SetEmployeePasswordRequest,
  type EmployeeResponse,
} from '@residencia/contracts';

import { LoadingSpinner } from '@/components/loading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toFormFailure } from '@/lib/form-errors';
import { validate } from '@/lib/validate';

import { useSetEmployeePassword } from '../queries';

/** An administrator sets a new password for an employee, who is signed out everywhere. */
export function EmployeePasswordDialog({
  employee,
  onOpenChange,
}: {
  /** The employee whose password is being set; null keeps the dialog closed. */
  employee: EmployeeResponse | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={employee !== null} onOpenChange={onOpenChange}>
      <DialogContent className="staff-dialog">
        {employee && (
          <PasswordForm key={employee.id} employee={employee} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PasswordForm({ employee, onDone }: { employee: EmployeeResponse; onDone: () => void }) {
  const id = useId();
  const setPassword = useSetEmployeePassword();
  const [password, setPasswordValue] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirmation?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const checked = validate(SetEmployeePasswordRequest, {
      password,
      version: employee.version,
    });
    const found = {
      password: checked.errors?.password,
      confirmation: confirmation === password ? undefined : 'As senhas não conferem.',
    };
    setErrors(found);
    if (!checked.data || found.confirmation) return;

    try {
      await setPassword.mutateAsync({ id: employee.id, body: checked.data });
    } catch (error) {
      setFormError(
        toFormFailure(error, 'Não foi possível definir a senha. Tente de novo.').message,
      );
      return;
    }
    onDone();
  }

  const passwordHelpId = `${id}-password-help`;
  const confirmationErrorId = `${id}-confirmation-error`;

  return (
    <>
      <DialogHeader>
        <DialogTitle>Definir senha</DialogTitle>
        <DialogDescription>
          Nova senha de {employee.name}. A pessoa sai de todos os aparelhos e passa a entrar com o
          CPF e esta senha. Entregue-a de forma segura e peça que ela a troque depois de entrar.
        </DialogDescription>
      </DialogHeader>

      <form noValidate onSubmit={(event) => void submit(event)} className="grid gap-4">
        {formError && (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-password`}>Nova senha</Label>
          <Input
            id={`${id}-password`}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPasswordValue(event.target.value)}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={passwordHelpId}
          />
          <p
            id={passwordHelpId}
            className={
              errors.password ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'
            }
          >
            {errors.password ?? `Use pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-confirmation`}>Confirme a nova senha</Label>
          <Input
            id={`${id}-confirmation`}
            type="password"
            autoComplete="new-password"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            aria-invalid={errors.confirmation ? true : undefined}
            aria-describedby={errors.confirmation ? confirmationErrorId : undefined}
          />
          {errors.confirmation && (
            <p id={confirmationErrorId} role="alert" className="text-sm text-destructive">
              {errors.confirmation}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Cancelar
          </Button>
          <Button type="submit" disabled={setPassword.isPending}>
            {setPassword.isPending ? (
              <>
                <LoadingSpinner />
                Salvando…
              </>
            ) : (
              'Definir senha'
            )}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
