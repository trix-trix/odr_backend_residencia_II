import { useId, useState, type FormEvent } from 'react';

import { LoginRequest, type AccountResponse } from '@residencia/contracts';

import { LoadingSpinner } from '@/components/loading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useLogin } from '@/features/auth/queries';
import { toFormFailure } from '@/lib/form-errors';
import { validate, type FieldErrors } from '@/lib/validate';

import { PasswordInput } from './password-input';

interface LoginFormProps {
  onSuccess: (account: AccountResponse) => void;
}

export function LoginForm({ onSuccess }: LoginFormProps) {
  const id = useId();
  const login = useLogin();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validate(LoginRequest, { email, password });
    if (result.errors) {
      setErrors(result.errors);
      setFormError(null);
      return;
    }

    setErrors({});
    setFormError(null);
    try {
      onSuccess(await login.mutateAsync(result.data));
    } catch (error) {
      // The message is deliberately generic: it never says which field is wrong.
      const failure = toFormFailure(error, 'Não foi possível entrar. Tente de novo.');
      setFormError(failure.message);
      setErrors(failure.fieldErrors);
    }
  }

  const emailError = errors.email;
  const passwordError = errors.password;

  return (
    <form className="flex flex-col gap-4" noValidate onSubmit={(event) => void submit(event)}>
      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-email`}>E-mail</Label>
        <Input
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? `${id}-email-error` : undefined}
          onChange={(event) => setEmail(event.target.value)}
        />
        {emailError && (
          <p id={`${id}-email-error`} role="alert" className="text-sm text-destructive">
            {emailError}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-password`}>Senha</Label>
        <PasswordInput
          id={`${id}-password`}
          autoComplete="current-password"
          value={password}
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={passwordError ? `${id}-password-error` : undefined}
          onChange={(event) => setPassword(event.target.value)}
        />
        {passwordError && (
          <p id={`${id}-password-error`} role="alert" className="text-sm text-destructive">
            {passwordError}
          </p>
        )}
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={login.isPending}>
        {login.isPending ? (
          <>
            <LoadingSpinner />
            Entrando…
          </>
        ) : (
          'Entrar'
        )}
      </Button>
    </form>
  );
}
