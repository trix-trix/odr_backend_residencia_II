import { useId, useState, type FormEvent } from 'react';

import { SimulatedStaffLoginRequest, type AccountResponse } from '@residencia/contracts';

import { LoadingSpinner } from '@/components/loading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSimulatedStaffLogin } from '@/features/auth/queries';
import { ApiRequestError } from '@/lib/api/client';
import { toFormFailure } from '@/lib/form-errors';
import { validate } from '@/lib/validate';

export const NOT_STAFF_MESSAGE = 'CPF não cadastrado como funcionário desta empresa.';

/**
 * Stands in for the Gov.br step when the API runs with STAFF_LOGIN_SIMULATION. Shown only when
 * the session reports `staffSignIn: 'SIMULATED'`, which the API never does in production.
 */
export function SimulatedStaffLoginForm({
  onSuccess,
}: {
  onSuccess: (account: AccountResponse) => void;
}) {
  const id = useId();
  const login = useSimulatedStaffLogin();
  const [cpf, setCpf] = useState('');
  const [cpfError, setCpfError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    // The contract accepts a formatted CPF and reduces it to its digits.
    const result = validate(SimulatedStaffLoginRequest, { cpf });
    if (result.errors) {
      setCpfError('Informe um CPF válido.');
      return;
    }

    setCpfError(null);
    try {
      onSuccess(await login.mutateAsync(result.data));
    } catch (error) {
      // The same answer for an unknown CPF, a disabled employee and another company.
      setFormError(
        error instanceof ApiRequestError && error.status === 401
          ? NOT_STAFF_MESSAGE
          : toFormFailure(error, 'Não foi possível entrar. Tente de novo.').message,
      );
    }
  }

  return (
    <form
      className="flex flex-col gap-3 rounded-lg border border-dashed p-4"
      noValidate
      aria-labelledby={`${id}-title`}
      onSubmit={(event) => void submit(event)}
    >
      <h2 id={`${id}-title`} className="font-heading text-base font-medium">
        Entrar como funcionário (simulação do gov.br)
      </h2>
      <p className="text-sm text-muted-foreground">
        Esta simulação substitui o gov.br apenas em desenvolvimento: basta o CPF de um funcionário
        cadastrado. Em produção, o acesso é pelo gov.br.
      </p>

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
          autoComplete="off"
          placeholder="000.000.000-00"
          value={cpf}
          aria-invalid={cpfError ? true : undefined}
          aria-describedby={cpfError ? `${id}-cpf-error` : undefined}
          onChange={(event) => setCpf(event.target.value)}
        />
        {cpfError && (
          <p id={`${id}-cpf-error`} className="text-sm text-destructive">
            {cpfError}
          </p>
        )}
      </div>

      <Button type="submit" variant="outline" className="w-full" disabled={login.isPending}>
        {login.isPending ? (
          <>
            <LoadingSpinner />
            Entrando…
          </>
        ) : (
          'Entrar como funcionário'
        )}
      </Button>
    </form>
  );
}
