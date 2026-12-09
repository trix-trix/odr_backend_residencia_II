import { useId, useState, type FormEvent } from 'react';

import { ChangePasswordRequest, PASSWORD_MIN_LENGTH } from '@residencia/contracts';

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
import { useChangePassword } from '@/features/auth/queries';
import { ApiRequestError } from '@/lib/api/client';
import { toFormFailure } from '@/lib/form-errors';
import { validate } from '@/lib/validate';

type Errors = { currentPassword?: string; newPassword?: string; confirmation?: string };

/** The signed-in account replaces its own password; its other sessions end. */
export function ChangePasswordDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Mounted only while open, so each opening starts empty. */}
        {open && <ChangePasswordForm onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const id = useId();
  const change = useChangePassword();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const checked = validate(ChangePasswordRequest, { currentPassword, newPassword });
    const found: Errors = {
      currentPassword: checked.errors?.currentPassword ? 'Informe a senha atual.' : undefined,
      newPassword: checked.errors?.newPassword,
      confirmation: confirmation === newPassword ? undefined : 'As senhas não conferem.',
    };
    setErrors(found);
    if (!checked.data || found.confirmation) return;

    try {
      await change.mutateAsync(checked.data);
    } catch (error) {
      if (
        error instanceof ApiRequestError &&
        error.status === 400 &&
        !error.fieldErrors.newPassword
      ) {
        setErrors({ currentPassword: 'A senha atual está incorreta.' });
        return;
      }
      setFormError(toFormFailure(error, 'Não foi possível trocar a senha. Tente de novo.').message);
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Senha alterada</DialogTitle>
          <DialogDescription>
            Use a nova senha nas próximas entradas. Você continua conectado aqui e saiu dos outros
            aparelhos.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" onClick={onDone}>
            Fechar
          </Button>
        </DialogFooter>
      </>
    );
  }

  const field = (
    key: keyof Errors,
    label: string,
    value: string,
    onChange: (value: string) => void,
    autoComplete: string,
    help?: string,
  ) => {
    const messageId = `${id}-${key}-message`;
    const message = errors[key] ?? help;
    return (
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-${key}`}>{label}</Label>
        <Input
          id={`${id}-${key}`}
          type="password"
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={errors[key] ? true : undefined}
          aria-describedby={message ? messageId : undefined}
        />
        {message && (
          <p
            id={messageId}
            className={errors[key] ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}
          >
            {message}
          </p>
        )}
      </div>
    );
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Alterar senha</DialogTitle>
        <DialogDescription>
          Ao trocar a senha, você sai de todos os outros aparelhos em que estiver conectado.
        </DialogDescription>
      </DialogHeader>

      <form noValidate onSubmit={(event) => void submit(event)} className="grid gap-4">
        {formError && (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}
        {field(
          'currentPassword',
          'Senha atual',
          currentPassword,
          setCurrentPassword,
          'current-password',
        )}
        {field(
          'newPassword',
          'Nova senha',
          newPassword,
          setNewPassword,
          'new-password',
          `Use pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`,
        )}
        {field(
          'confirmation',
          'Confirme a nova senha',
          confirmation,
          setConfirmation,
          'new-password',
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Cancelar
          </Button>
          <Button type="submit" disabled={change.isPending}>
            {change.isPending ? (
              <>
                <LoadingSpinner />
                Salvando…
              </>
            ) : (
              'Alterar senha'
            )}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
