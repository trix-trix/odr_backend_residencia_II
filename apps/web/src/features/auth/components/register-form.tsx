import { useId, useState, type ChangeEvent, type FormEvent } from 'react';

import { type AccountResponse, PASSWORD_MIN_LENGTH, RegisterRequest } from '@residencia/contracts';

import { LoadingSpinner } from '@/components/loading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toFormFailure } from '@/lib/form-errors';
import { type FieldErrors, validate } from '@/lib/validate';

import { useRegister } from '../queries';
import { PasswordInput } from './password-input';

type Field = keyof RegisterRequest;

const EMPTY_VALUES: RegisterRequest = { name: '', email: '', password: '' };

function describedBy(...ids: (string | false | undefined)[]): string | undefined {
  return ids.filter(Boolean).join(' ') || undefined;
}

export function RegisterForm({
  onRegistered,
}: {
  onRegistered: (account: AccountResponse) => void;
}) {
  const id = useId();
  const register = useRegister();
  const [values, setValues] = useState<RegisterRequest>(EMPTY_VALUES);
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const localErrors = validate(RegisterRequest, values).errors ?? {};

  // Local rules speak only after the field was left or the form was submitted.
  // Server errors only exist after a submit, so they always show when present.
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

    const result = validate(RegisterRequest, values);
    if (result.errors) {
      const first = (['name', 'email', 'password'] as const).find((field) => result.errors[field]);
      if (first) document.getElementById(`${id}-${first}`)?.focus();
      return;
    }

    let account: AccountResponse;
    try {
      account = await register.mutateAsync(result.data);
    } catch (error) {
      // Deliberately neutral for an existing e-mail: the form never says whether an account exists.
      const failure = toFormFailure(error, 'Não foi possível criar sua conta. Tente de novo.');
      setFormError(failure.message);
      setServerErrors(failure.fieldErrors);
      return;
    }
    onRegistered(account);
  }

  const nameError = messageFor('name');
  const emailError = messageFor('email');
  const passwordError = messageFor('password');
  const nameErrorId = `${id}-name-error`;
  const emailErrorId = `${id}-email-error`;
  const passwordHelpId = `${id}-password-help`;
  const passwordErrorId = `${id}-password-error`;

  return (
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
          <p id={nameErrorId} role="alert" className="text-sm text-destructive">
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
          <p id={emailErrorId} role="alert" className="text-sm text-destructive">
            {emailError}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-password`}>Senha</Label>
        <PasswordInput
          id={`${id}-password`}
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
          <p id={passwordErrorId} role="alert" className="text-sm text-destructive">
            {passwordError}
          </p>
        )}
      </div>

      <Button type="submit" disabled={register.isPending} className="w-full">
        {register.isPending ? (
          <>
            <LoadingSpinner />
            Criando conta…
          </>
        ) : (
          'Criar conta'
        )}
      </Button>
    </form>
  );
}
