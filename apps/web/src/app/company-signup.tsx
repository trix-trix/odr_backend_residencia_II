import {
  COMPANY_SLUG_PATTERN,
  CompanyResponse,
  CompanySignupRequest,
  CompanySlug,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  RESERVED_COMPANY_SLUGS,
  isValidCnpj,
  isValidCpf,
} from '@residencia/contracts';
import { ArrowLeftIcon } from 'lucide-react';
import { useState } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ApiRequestError, apiRequest } from '@/lib/api/client';
import { companyBasepath } from '@/lib/company';
import { useDocumentTitle } from '@/lib/document-title';
import { messageForError } from '@/lib/error-messages';
import type { FieldErrors } from '@/lib/validate';

interface SignupFormValues {
  slug: string;
  legalName: string;
  tradeName: string;
  cpfCnpj: string;
  adminName: string;
  adminCpf: string;
  adminPassword: string;
  adminPasswordConfirmation: string;
}

const EMPTY_VALUES: SignupFormValues = {
  slug: '',
  legalName: '',
  tradeName: '',
  cpfCnpj: '',
  adminName: '',
  adminCpf: '',
  adminPassword: '',
  adminPasswordConfirmation: '',
};

const SERVER_FIELD_MAP: Record<string, keyof SignupFormValues> = {
  slug: 'slug',
  legalName: 'legalName',
  tradeName: 'tradeName',
  cpfCnpj: 'cpfCnpj',
  'admin.name': 'adminName',
  'admin.cpf': 'adminCpf',
  'admin.password': 'adminPassword',
};

function translateServerFieldError(field: keyof SignupFormValues, message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('reserved')) return 'Este endereço é reservado. Escolha outro.';
  if (lower.includes('lowercase letters')) {
    return 'Use de 3 a 40 letras minúsculas, números ou hífens.';
  }
  if (lower.includes('cpf or cnpj')) return 'Informe um CPF ou CNPJ válido.';
  if (lower.includes('valid cpf')) return 'Informe um CPF válido.';
  if (field === 'adminPassword')
    return `Use de ${PASSWORD_MIN_LENGTH} a ${PASSWORD_MAX_LENGTH} caracteres.`;
  if (lower.includes('already exists') || field === 'slug') {
    if (lower.includes('already') || lower.includes('taken')) {
      return 'Já existe uma empresa com este endereço. Escolha outro.';
    }
  }
  return message;
}

function validateSignup(values: SignupFormValues): {
  data: CompanySignupRequest | null;
  errors: FieldErrors;
} {
  const errors: FieldErrors = {};
  const slug = values.slug.trim();
  const legalName = values.legalName.trim();
  const tradeName = values.tradeName.trim();
  const cpfCnpj = values.cpfCnpj.trim();
  const adminName = values.adminName.trim();
  const adminCpf = values.adminCpf.trim();

  if (!slug) {
    errors.slug = 'Informe o endereço da empresa.';
  } else if (!COMPANY_SLUG_PATTERN.test(slug)) {
    errors.slug = 'Use de 3 a 40 letras minúsculas, números ou hífens.';
  } else if (RESERVED_COMPANY_SLUGS.includes(slug)) {
    errors.slug = 'Este endereço é reservado. Escolha outro.';
  }

  if (!tradeName) {
    errors.tradeName = 'Informe o nome fantasia.';
  } else if (tradeName.length > 200) {
    errors.tradeName = 'Use no máximo 200 caracteres.';
  }

  if (!legalName) {
    errors.legalName = 'Informe a razão social.';
  } else if (legalName.length > 200) {
    errors.legalName = 'Use no máximo 200 caracteres.';
  }

  if (!cpfCnpj) {
    errors.cpfCnpj = 'Informe o CPF ou CNPJ.';
  } else if (!isValidCpf(cpfCnpj) && !isValidCnpj(cpfCnpj)) {
    errors.cpfCnpj = 'Informe um CPF ou CNPJ válido.';
  }

  if (!adminName) {
    errors.adminName = 'Informe o nome do administrador.';
  } else if (adminName.length > 120) {
    errors.adminName = 'Use no máximo 120 caracteres.';
  }

  if (!adminCpf) {
    errors.adminCpf = 'Informe o CPF do administrador.';
  } else if (!isValidCpf(adminCpf)) {
    errors.adminCpf = 'Informe um CPF válido.';
  }

  if (values.adminPassword.length < PASSWORD_MIN_LENGTH) {
    errors.adminPassword = `Use pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  } else if (values.adminPassword.length > PASSWORD_MAX_LENGTH) {
    errors.adminPassword = `Use no máximo ${PASSWORD_MAX_LENGTH} caracteres.`;
  }

  if (values.adminPasswordConfirmation !== values.adminPassword) {
    errors.adminPasswordConfirmation = 'As senhas não conferem.';
  }

  if (Object.keys(errors).length > 0) {
    return { data: null, errors };
  }

  const parsed = CompanySignupRequest.safeParse({
    slug,
    legalName,
    tradeName,
    cpfCnpj,
    admin: {
      name: adminName,
      cpf: adminCpf,
      password: values.adminPassword,
    },
  });

  if (!parsed.success) {
    return {
      data: null,
      errors: { _form: 'Confira os dados informados e tente novamente.' },
    };
  }

  return { data: parsed.data, errors: {} };
}

export function CompanySignup({ onBack }: { onBack: () => void }) {
  useDocumentTitle('Cadastrar nova empresa');
  const [values, setValues] = useState<SignupFormValues>(EMPTY_VALUES);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [pending, setPending] = useState(false);

  function updateField(field: keyof SignupFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError('');
  }

  async function submit() {
    const validation = validateSignup(values);
    if (!validation.data) {
      setFieldErrors(validation.errors);
      setFormError(validation.errors._form ?? '');
      return;
    }

    setPending(true);
    setFieldErrors({});
    setFormError('');
    try {
      // Signup creates a new company and must never send X-Company, even from an unknown-slug URL.
      const created = await apiRequest({
        path: '/api/companies',
        method: 'POST',
        body: validation.data,
        schema: CompanyResponse,
        includeCompany: false,
      });
      // Straight to the staff sign-in, where the new administrator enters with CPF and password.
      window.location.assign(`${companyBasepath(created.slug)}/funcionarios`);
    } catch (error) {
      if (error instanceof ApiRequestError) {
        if (error.status === 409) {
          const conflictMessage = 'Já existe uma empresa com este endereço. Escolha outro.';
          setFieldErrors({ slug: conflictMessage });
          setFormError(conflictMessage);
          return;
        }
        if (error.status === 400) {
          const mapped: FieldErrors = {};
          for (const [key, message] of Object.entries(error.fieldErrors)) {
            const target = SERVER_FIELD_MAP[key];
            if (target) {
              mapped[target] = translateServerFieldError(target, message);
            }
          }
          setFieldErrors(mapped);
          setFormError(
            Object.keys(mapped).length > 0
              ? 'Confira os campos destacados e tente novamente.'
              : messageForError(error, 'Confira os dados informados e tente novamente.'),
          );
          return;
        }
      }
      setFormError(
        messageForError(
          error,
          'Não foi possível cadastrar a empresa. Verifique sua conexão e tente novamente.',
        ),
      );
    } finally {
      setPending(false);
    }
  }

  const slugPreview = CompanySlug.safeParse(values.slug.trim());

  return (
    <Card className="public-form public-company-signup ring-0">
      <CardHeader>
        <CardTitle>
          <h1 className="public-form-title">Cadastrar nova empresa</h1>
        </CardTitle>
        <CardDescription className="public-copy mt-2">
          Crie o ambiente da sua empresa para atender consumidores e configurar sua equipe.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-5 sm:grid-cols-2"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {formError ? (
            <Alert variant="destructive" className="sm:col-span-2">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}

          <Field className="sm:col-span-2" data-invalid={fieldErrors.slug ? true : undefined}>
            <FieldLabel htmlFor="signup-slug">Endereço da empresa</FieldLabel>
            <Input
              id="signup-slug"
              value={values.slug}
              onChange={(event) => updateField('slug', event.target.value)}
              placeholder="minha-empresa"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              disabled={pending}
              aria-invalid={fieldErrors.slug ? true : undefined}
              aria-describedby="signup-slug-hint"
            />
            {fieldErrors.slug ? (
              <FieldError id="signup-slug-hint">{fieldErrors.slug}</FieldError>
            ) : (
              <FieldDescription id="signup-slug-hint">
                {slugPreview.success ? (
                  <>
                    Endereço para compartilhar após o cadastro{' '}
                    <span className="font-mono break-all text-foreground">
                      {window.location.origin}
                      {companyBasepath(slugPreview.data)}/
                    </span>
                  </>
                ) : (
                  'Use de 3 a 40 letras minúsculas, números ou hífens.'
                )}
              </FieldDescription>
            )}
          </Field>

          <Field data-invalid={fieldErrors.tradeName ? true : undefined}>
            <FieldLabel htmlFor="signup-trade-name">Nome fantasia</FieldLabel>
            <Input
              id="signup-trade-name"
              value={values.tradeName}
              onChange={(event) => updateField('tradeName', event.target.value)}
              placeholder="Minha Empresa"
              maxLength={200}
              disabled={pending}
              aria-invalid={fieldErrors.tradeName ? true : undefined}
              aria-describedby={fieldErrors.tradeName ? 'signup-trade-name-error' : undefined}
            />
            {fieldErrors.tradeName ? (
              <FieldError id="signup-trade-name-error">{fieldErrors.tradeName}</FieldError>
            ) : null}
          </Field>

          <Field data-invalid={fieldErrors.legalName ? true : undefined}>
            <FieldLabel htmlFor="signup-legal-name">Razão social</FieldLabel>
            <Input
              id="signup-legal-name"
              value={values.legalName}
              onChange={(event) => updateField('legalName', event.target.value)}
              placeholder="Minha Empresa Comércio Ltda"
              maxLength={200}
              disabled={pending}
              aria-invalid={fieldErrors.legalName ? true : undefined}
              aria-describedby={fieldErrors.legalName ? 'signup-legal-name-error' : undefined}
            />
            {fieldErrors.legalName ? (
              <FieldError id="signup-legal-name-error">{fieldErrors.legalName}</FieldError>
            ) : null}
          </Field>

          <Field data-invalid={fieldErrors.cpfCnpj ? true : undefined}>
            <FieldLabel htmlFor="signup-cpf-cnpj">CPF ou CNPJ</FieldLabel>
            <Input
              id="signup-cpf-cnpj"
              value={values.cpfCnpj}
              onChange={(event) => updateField('cpfCnpj', event.target.value)}
              placeholder="11.222.333/0001-81"
              maxLength={18}
              disabled={pending}
              aria-invalid={fieldErrors.cpfCnpj ? true : undefined}
              aria-describedby={fieldErrors.cpfCnpj ? 'signup-cpf-cnpj-error' : undefined}
            />
            {fieldErrors.cpfCnpj ? (
              <FieldError id="signup-cpf-cnpj-error">{fieldErrors.cpfCnpj}</FieldError>
            ) : null}
          </Field>

          <fieldset className="grid gap-4 rounded-xl border p-4 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-sm font-medium">Primeiro administrador</legend>
            <p className="text-sm text-muted-foreground sm:col-span-2">
              Este administrador terá acesso completo para configurar setores, categorias, equipe e
              identidade visual. Ele entra na área de funcionários com o CPF e a senha definidos
              aqui.
            </p>

            <Field data-invalid={fieldErrors.adminName ? true : undefined}>
              <FieldLabel htmlFor="signup-admin-name">Nome do administrador</FieldLabel>
              <Input
                id="signup-admin-name"
                value={values.adminName}
                onChange={(event) => updateField('adminName', event.target.value)}
                placeholder="Ana Silva"
                maxLength={120}
                disabled={pending}
                aria-invalid={fieldErrors.adminName ? true : undefined}
                aria-describedby={fieldErrors.adminName ? 'signup-admin-name-error' : undefined}
              />
              {fieldErrors.adminName ? (
                <FieldError id="signup-admin-name-error">{fieldErrors.adminName}</FieldError>
              ) : null}
            </Field>

            <Field data-invalid={fieldErrors.adminCpf ? true : undefined}>
              <FieldLabel htmlFor="signup-admin-cpf">CPF do administrador</FieldLabel>
              <Input
                id="signup-admin-cpf"
                value={values.adminCpf}
                onChange={(event) => updateField('adminCpf', event.target.value)}
                placeholder="529.982.247-25"
                maxLength={14}
                disabled={pending}
                aria-invalid={fieldErrors.adminCpf ? true : undefined}
                aria-describedby={fieldErrors.adminCpf ? 'signup-admin-cpf-error' : undefined}
              />
              {fieldErrors.adminCpf ? (
                <FieldError id="signup-admin-cpf-error">{fieldErrors.adminCpf}</FieldError>
              ) : null}
            </Field>

            <Field data-invalid={fieldErrors.adminPassword ? true : undefined}>
              <FieldLabel htmlFor="signup-admin-password">Senha do administrador</FieldLabel>
              <Input
                id="signup-admin-password"
                type="password"
                autoComplete="new-password"
                value={values.adminPassword}
                onChange={(event) => updateField('adminPassword', event.target.value)}
                maxLength={PASSWORD_MAX_LENGTH}
                disabled={pending}
                aria-invalid={fieldErrors.adminPassword ? true : undefined}
                aria-describedby="signup-admin-password-hint"
              />
              {fieldErrors.adminPassword ? (
                <FieldError id="signup-admin-password-hint">{fieldErrors.adminPassword}</FieldError>
              ) : (
                <FieldDescription id="signup-admin-password-hint">
                  Use pelo menos {PASSWORD_MIN_LENGTH} caracteres.
                </FieldDescription>
              )}
            </Field>

            <Field data-invalid={fieldErrors.adminPasswordConfirmation ? true : undefined}>
              <FieldLabel htmlFor="signup-admin-password-confirmation">Confirme a senha</FieldLabel>
              <Input
                id="signup-admin-password-confirmation"
                type="password"
                autoComplete="new-password"
                value={values.adminPasswordConfirmation}
                onChange={(event) => updateField('adminPasswordConfirmation', event.target.value)}
                maxLength={PASSWORD_MAX_LENGTH}
                disabled={pending}
                aria-invalid={fieldErrors.adminPasswordConfirmation ? true : undefined}
                aria-describedby={
                  fieldErrors.adminPasswordConfirmation
                    ? 'signup-admin-password-confirmation-error'
                    : undefined
                }
              />
              {fieldErrors.adminPasswordConfirmation ? (
                <FieldError id="signup-admin-password-confirmation-error">
                  {fieldErrors.adminPasswordConfirmation}
                </FieldError>
              ) : null}
            </Field>
          </fieldset>

          <Button disabled={pending} type="submit" size="lg" className="w-full sm:col-span-2">
            {pending ? 'Cadastrando…' : 'Cadastrar empresa'}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={onBack}
            className="w-full sm:col-span-2"
          >
            <ArrowLeftIcon aria-hidden />
            Voltar para acessar empresa
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
