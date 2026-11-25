import { KeyLoginRequest, type AccountResponse } from '@residencia/contracts';
import { useState, type FormEvent } from 'react';

import { LoadingSpinner } from '@/components/loading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useKeyLogin } from '@/features/auth/queries';
import { getTicketByTrackingCode } from '@/features/tickets/api';
import { ApiRequestError } from '@/lib/api/client';
import { toFormFailure } from '@/lib/form-errors';
import { validate, type FieldErrors } from '@/lib/validate';

const HELP_ID = 'key-login-help';
const KEY_ERROR_ID = 'key-login-key-error';
const TRACKING_HELP_ID = 'key-login-tracking-code-help';

/** Lets a visitor who registered a case without signing in return to it with their key. */
export function KeyLoginForm({
  onSuccess,
}: {
  onSuccess: (
    account: AccountResponse,
    ticketId?: string,
    notFoundCode?: string,
    lookupFailedCode?: string,
  ) => void;
}) {
  const [key, setKey] = useState('');
  const [trackingCode, setTrackingCode] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [errors, setErrors] = useState<FieldErrors | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const keyLogin = useKeyLogin();
  const isSubmitting = keyLogin.isPending || lookingUp;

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
    const code = trackingCode.trim();
    if (!code) {
      onSuccess(account);
      return;
    }
    const normalized = code.toUpperCase();
    setLookingUp(true);
    try {
      const ticket = await getTicketByTrackingCode(normalized);
      onSuccess(account, ticket.id);
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 404) {
        onSuccess(account, undefined, normalized);
      } else {
        onSuccess(account, undefined, undefined, normalized);
      }
    } finally {
      setLookingUp(false);
    }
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
          inputMode="numeric"
          placeholder="Ex.: 48291037"
          className="font-mono tracking-widest tabular-nums"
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

      <div className="flex flex-col gap-2">
        <Label htmlFor="key-login-tracking-code">Código de acompanhamento (opcional)</Label>
        <Input
          id="key-login-tracking-code"
          name="trackingCode"
          placeholder="Ex.: K7QM-4TXP-92HD"
          autoComplete="off"
          spellCheck={false}
          aria-describedby={TRACKING_HELP_ID}
          value={trackingCode}
          onChange={(event) => setTrackingCode(event.target.value)}
        />
        <p id={TRACKING_HELP_ID} className="text-sm text-muted-foreground">
          Para ir direto a um caso específico após validar a chave.
        </p>
      </div>

      {formError !== null ? (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}

      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? (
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
