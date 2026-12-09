import { useId, useState, type FormEvent } from 'react';

import { StaffLoginRequest, type AccountResponse } from '@residencia/contracts';

import { LoadingSpinner } from '@/components/loading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useStaffLogin } from '@/features/auth/queries';
import { ApiRequestError } from '@/lib/api/client';
import { toFormFailure } from '@/lib/form-errors';
import { validate } from '@/lib/validate';

import { PasswordInput } from './password-input';

export const STAFF_LOGIN_REFUSED_MESSAGE = 'CPF ou senha incorretos.';

/** Staff sign in with their CPF and the password their administrator gave them. */
export function StaffLoginForm({ onSuccess }: { onSuccess: (account: AccountResponse) => void }) {
  const id = useId();
  const login = useStaffLogin();
  const [cpf, setCpf] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ cpf?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    // The contract accepts a formatted CPF and reduces it to its digits.
    const result = validate(StaffLoginRequest, { cpf, password });
    if (result.errors) {
      setErrors({
        cpf: result.errors.cpf ? 'Informe um CPF válido.' : undefined,
        password: result.errors.password ? 'Informe sua senha.' : undefined,
      });
      return;
    }

    setErrors({});
    try {
      onSuccess(await login.mutateAsync(result.data));
    } catch (error) {
      // One answer for an unknown CPF, a wrong password, a disabled employee and another company.
      setFormError(
        error instanceof ApiRequestError && error.status === 401
          ? STAFF_LOGIN_REFUSED_MESSAGE
          : toFormFailure(error, 'Não foi possível entrar. Tente de novo.').message,
      );
    }
  }

  const cpfErrorId = `${id}-cpf-error`;
  const passwordErrorId = `${id}-password-error`;

  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      aria-label="Entrar como funcionário"
      onSubmit={(event) => void submit(event)}
    >
      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-cpf`}>CPF</Label>
        <Input
          id={`${id}-cpf`}
          name="cpf"
          inputMode="numeric"
          autoComplete="username"
          placeholder="000.000.000-00"
          value={cpf}
          aria-invalid={errors.cpf ? true : undefined}
          aria-describedby={errors.cpf ? cpfErrorId : undefined}
          onChange={(event) => setCpf(event.target.value)}
        />
        {errors.cpf && (
          <p id={cpfErrorId} className="text-sm text-destructive">
            {errors.cpf}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-password`}>Senha</Label>
        <PasswordInput
          id={`${id}-password`}
          autoComplete="current-password"
          value={password}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? passwordErrorId : undefined}
          onChange={(event) => setPassword(event.target.value)}
        />
        {errors.password && (
          <p id={passwordErrorId} className="text-sm text-destructive">
            {errors.password}
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          Esqueceu a senha? Peça ao administrador da sua empresa para definir uma nova.
        </p>
      </div>

      <Button type="submit" className="w-full" disabled={login.isPending}>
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
