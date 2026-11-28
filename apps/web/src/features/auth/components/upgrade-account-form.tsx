import { useId, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  type AccountResponse,
  PASSWORD_MIN_LENGTH,
  UpgradeAnonymousRequest,
} from '@residencia/contracts';

import { LoadingSpinner } from '@/components/loading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toFormFailure } from '@/lib/form-errors';
import { type FieldErrors, validate } from '@/lib/validate';

import { useUpgradeAnonymousAccount } from '../queries';

type Field = keyof UpgradeAnonymousRequest;

const EMPTY_VALUES: UpgradeAnonymousRequest = { name: '', email: '', password: '' };

function describedBy(...ids: (string | false | undefined)[]): string | undefined {
  return ids.filter(Boolean).join(' ') || undefined;
}

/**
 * Lets an authenticated anonymous consumer attach name, email and password in place,
 * preserving existing tickets and revoking the previous anonymous access code.
 */
export function UpgradeAccountForm({
  onUpgraded,
}: {
  onUpgraded?: (account: AccountResponse) => void;
}) {
  const id = useId();
  const upgrade = useUpgradeAnonymousAccount();
  const [values, setValues] = useState<UpgradeAnonymousRequest>(EMPTY_VALUES);
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const localErrors = validate(UpgradeAnonymousRequest, values).errors ?? {};

  function messageFor(field: Field): string | undefined {
    const showLocal = submitted || touched[field] === true;
    return (showLocal ? localErrors[field] : undefined) ?? serverErrors[field];
  }

  function update(field: Field) {
    return (event: ChangeEvent<HTMLInputElement>) =>
      setValues((current) => ({ ...current, [field]: event.target.value }));
  }

  function touch(field: Field) {
    return () => setTouched((current) => ({ ...current, [field]: true }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setFormError(null);
    setServerErrors({});

    const result = validate(UpgradeAnonymousRequest, values);
    if (result.errors) return;

    let account: AccountResponse;
    try {
      account = await upgrade.mutateAsync(result.data);
    } catch (error) {
      const failure = toFormFailure(
        error,
        'Não foi possível identificar sua conta. Tente novamente.',
      );
      setFormError(failure.message);
      setServerErrors(failure.fieldErrors);
      return;
    }
    onUpgraded?.(account);
  }

  const nameError = messageFor('name');
  const emailError = messageFor('email');
  const passwordError = messageFor('password');
  const nameErrorId = `${id}-name-error`;
  const emailErrorId = `${id}-email-error`;
  const passwordHelpId = `${id}-password-help`;
  const passwordErrorId = `${id}-password-error`;

  return (
    <section
      aria-label="Identificar minha conta"
      className="flex flex-col gap-4 rounded-xl border bg-card p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold">Identificar minha conta</h2>
        <p className="text-sm text-muted-foreground">
          Adicione seu nome, e-mail e senha para acompanhar seus chamados com login tradicional sem
          perder o histórico atual. Após a identificação, o código de acesso anônimo anterior será
          revogado permanentemente.
        </p>
      </div>

      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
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
            autoComplete="name"
            value={values.name}
            onChange={update('name')}
            onBlur={touch('name')}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={describedBy(nameError && nameErrorId)}
          />
          {nameError && (
            <p id={nameErrorId} className="text-sm text-destructive">
              {nameError}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-email`}>E-mail</Label>
          <Input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="email"
            value={values.email}
            onChange={update('email')}
            onBlur={touch('email')}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={describedBy(emailError && emailErrorId)}
          />
          {emailError && (
            <p id={emailErrorId} className="text-sm text-destructive">
              {emailError}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-password`}>Senha</Label>
          <Input
            id={`${id}-password`}
            name="password"
            type="password"
            autoComplete="new-password"
            value={values.password}
            onChange={update('password')}
            onBlur={touch('password')}
            aria-invalid={passwordError ? true : undefined}
            aria-describedby={describedBy(passwordHelpId, passwordError && passwordErrorId)}
          />
          <p id={passwordHelpId} className="text-sm text-muted-foreground">
            Use pelo menos {PASSWORD_MIN_LENGTH} caracteres.
          </p>
          {passwordError && (
            <p id={passwordErrorId} className="text-sm text-destructive">
              {passwordError}
            </p>
          )}
        </div>

        <Button type="submit" disabled={upgrade.isPending} className="w-fit">
          {upgrade.isPending ? (
            <>
              <LoadingSpinner />
              Identificando conta…
            </>
          ) : (
            'Identificar minha conta'
          )}
        </Button>
      </form>
    </section>
  );
}
