import { useId, useState, type FormEvent } from 'react';

import { PASSWORD_MIN_LENGTH, PasswordResetConfirmRequest } from '@residencia/contracts';

import { LoadingSpinner } from '@/components/loading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { ApiRequestError } from '@/lib/api/client';
import { messageForError } from '@/lib/error-messages';
import { validate } from '@/lib/validate';

import { useConfirmPasswordReset } from '../queries';
import { PasswordInput } from './password-input';

/** Chooses the new password for the account behind `token`. */
export function ResetPasswordForm({
  token,
  onDone,
  onInvalidLink,
}: {
  token: string;
  onDone: () => void;
  onInvalidLink: () => void;
}) {
  const id = useId();
  const confirm = useConfirmPasswordReset();
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [repeatError, setRepeatError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const result = validate(PasswordResetConfirmRequest, { token, password });
    const mismatch = password !== repeated ? 'As senhas não são iguais.' : null;
    setPasswordError(result.errors?.password ?? null);
    setRepeatError(mismatch);
    if (result.errors?.token) {
      onInvalidLink();
      return;
    }
    if (result.errors || mismatch) return;

    try {
      await confirm.mutateAsync(result.data);
    } catch (error) {
      // The API answers every unusable token with the same 400; a password problem names its field.
      if (error instanceof ApiRequestError && error.status === 400) {
        if (error.fieldErrors.password) {
          setPasswordError(messageForError(error, 'Escolha outra senha.'));
          return;
        }
        onInvalidLink();
        return;
      }
      setFormError(messageForError(error, 'Não foi possível trocar a senha. Tente de novo.'));
      return;
    }
    onDone();
  }

  const helpId = `${id}-password-help`;
  const passwordErrorId = `${id}-password-error`;
  const repeatErrorId = `${id}-repeat-error`;
  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-password`}>Nova senha</Label>
        <PasswordInput
          id={`${id}-password`}
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={[helpId, passwordError && passwordErrorId].filter(Boolean).join(' ')}
        />
        <p id={helpId} className="text-sm text-muted-foreground">
          Use pelo menos {PASSWORD_MIN_LENGTH} caracteres.
        </p>
        {passwordError && (
          <p id={passwordErrorId} className="text-sm text-destructive">
            {passwordError}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-repeat`}>Repita a nova senha</Label>
        <PasswordInput
          id={`${id}-repeat`}
          autoComplete="new-password"
          value={repeated}
          onChange={(event) => setRepeated(event.target.value)}
          aria-invalid={repeatError ? true : undefined}
          aria-describedby={repeatError ? repeatErrorId : undefined}
        />
        {repeatError && (
          <p id={repeatErrorId} className="text-sm text-destructive">
            {repeatError}
          </p>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Ao trocar a senha, você sai da conta em todos os aparelhos.
      </p>
      <Button type="submit" disabled={confirm.isPending} className="w-full">
        {confirm.isPending ? (
          <>
            <LoadingSpinner />
            Salvando…
          </>
        ) : (
          'Salvar nova senha'
        )}
      </Button>
    </form>
  );
}
