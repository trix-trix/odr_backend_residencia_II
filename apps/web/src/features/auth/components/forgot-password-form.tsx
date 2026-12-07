import { useId, useState, type FormEvent } from 'react';

import { PasswordResetRequest } from '@residencia/contracts';

import { LoadingSpinner } from '@/components/loading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { messageForError } from '@/lib/error-messages';
import { validate } from '@/lib/validate';

import { useRequestPasswordReset } from '../queries';

/**
 * Asks for a reset link. The confirmation is worded the same whether or not the e-mail has an
 * account, matching the API, so the form never tells anyone who is registered.
 */
export function ForgotPasswordForm() {
  const id = useId();
  const request = useRequestPasswordReset();
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validate(PasswordResetRequest, { email });
    if (result.errors) {
      setFieldError(result.errors.email ?? 'Informe um e-mail válido.');
      return;
    }
    setFieldError(null);
    try {
      await request.mutateAsync(result.data);
    } catch {
      return;
    }
    setSentTo(result.data.email);
  }

  if (sentTo) {
    return (
      <Alert role="status">
        <AlertDescription>
          Se houver uma conta com o e-mail {sentTo}, enviamos um link para criar uma nova senha. Ele
          vale por 30 minutos e só pode ser usado uma vez. Confira também a caixa de spam.
        </AlertDescription>
      </Alert>
    );
  }

  const errorId = `${id}-email-error`;
  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {request.isError && (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(request.error, 'Não foi possível enviar o link. Tente de novo.')}
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-email`}>E-mail da conta</Label>
        <Input
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={fieldError ? true : undefined}
          aria-describedby={fieldError ? errorId : undefined}
        />
        {fieldError && (
          <p id={errorId} className="text-sm text-destructive">
            {fieldError}
          </p>
        )}
      </div>
      <Button type="submit" disabled={request.isPending} className="w-full">
        {request.isPending ? (
          <>
            <LoadingSpinner />
            Enviando…
          </>
        ) : (
          'Enviar link'
        )}
      </Button>
    </form>
  );
}
