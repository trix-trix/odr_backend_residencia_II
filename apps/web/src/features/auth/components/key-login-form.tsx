import { KeyLoginRequest, type AccountResponse } from '@residencia/contracts';
import { useState, type FormEvent } from 'react';

import { LoadingSpinner } from '@/components/loading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useKeyLogin } from '@/features/auth/queries';
import { toFormFailure } from '@/lib/form-errors';
import { validate, type FieldErrors } from '@/lib/validate';

const HELP_ID = 'key-login-help';
const KEY_ERROR_ID = 'key-login-key-error';

/** Lets a visitor who registered a case without signing in return to it with their key. */
export function KeyLoginForm({ onSuccess }: { onSuccess: (account: AccountResponse) => void }) {
  const [key, setKey] = useState('');
  const [errors, setErrors] = useState<FieldErrors | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const keyLogin = useKeyLogin();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validate(KeyLoginRequest, { key });
    setErrors(result.errors);
    if (result.errors) return;

    setFormError(null);
    let account: AccountResponse;
    try {
      account = await keyLogin.mutateAsync(result.data);
    } catch (error) {
      // The server gives the same answer for a missing, malformed or wrong key,
      // so the field is not marked invalid here.
      setFormError(
        toFormFailure(error, 'Não foi possível entrar com a chave. Tente de novo.').message,
      );
      return;
    }
    onSuccess(account);
  }

  const keyError = errors?.key;
  const describedBy = keyError !== undefined ? `${HELP_ID} ${KEY_ERROR_ID}` : HELP_ID;

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="key-login-key">Chave de acesso</Label>
        <Input
          id="key-login-key"
          name="key"
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="off"
          value={key}
          onChange={(event) => setKey(event.target.value)}
          aria-invalid={keyError !== undefined || undefined}
          aria-describedby={describedBy}
        />
        <p id={HELP_ID} className="text-sm text-muted-foreground">
          Por segurança, não é possível recuperar uma chave perdida.
        </p>
        {keyError !== undefined ? (
          <p id={KEY_ERROR_ID} className="text-sm text-destructive">
            {keyError}
          </p>
        ) : null}
      </div>

      {formError !== null ? (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}

      <Button type="submit" disabled={keyLogin.isPending}>
        {keyLogin.isPending ? (
          <>
            <LoadingSpinner aria-hidden="true" />
            Verificando…
          </>
        ) : (
          'Acessar meu caso'
        )}
      </Button>
    </form>
  );
}
