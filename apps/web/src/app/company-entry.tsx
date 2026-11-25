import { AuthSessionResponse, COMPANY_HEADER_NAME, CompanySlug } from '@residencia/contracts';
import { ArrowLeftIcon, Building2Icon } from 'lucide-react';
import { useState } from 'react';

import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { companyBasepath, companyFromPath } from '@/lib/company';
import { useDocumentTitle } from '@/lib/document-title';

import { CompanySignup } from './company-signup';

/** The company whose page sent the visitor here, if any: the way back after "Trocar empresa". */
function previousCompany(): string | null {
  try {
    const referrer = new URL(document.referrer);
    return referrer.origin === window.location.origin ? companyFromPath(referrer.pathname) : null;
  } catch {
    return null;
  }
}

/** `unknownSlug` is a company the address named and the API does not know. */
export function CompanyEntry({ unknownSlug }: { unknownSlug?: string }) {
  const [mode, setMode] = useState<'enter' | 'signup'>('enter');
  useDocumentTitle(
    mode === 'signup'
      ? 'Cadastrar nova empresa'
      : unknownSlug
        ? 'Empresa não encontrada'
        : 'Acessar uma empresa',
  );
  const [slug, setSlug] = useState('');
  const back = unknownSlug ? null : previousCompany();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function enter() {
    const parsed = CompanySlug.safeParse(slug.trim());
    if (!parsed.success) {
      setError('Endereço inválido: use de 3 a 40 letras minúsculas, números ou hífens.');
      return;
    }
    setPending(true);
    setError('');
    try {
      const response = await fetch('/api/auth/session', {
        credentials: 'include',
        headers: { [COMPANY_HEADER_NAME]: parsed.data },
      });
      if (!response.ok) {
        setError(
          response.status === 404
            ? 'Empresa não encontrada.'
            : 'Não foi possível acessar a empresa. Tente novamente.',
        );
        return;
      }
      AuthSessionResponse.parse(await response.json());
      // A full navigation discards all queries and in-flight work from the previous company.
      window.location.assign(`${companyBasepath(parsed.data)}/`);
    } catch {
      setError('Não foi possível acessar a empresa. Verifique sua conexão e tente novamente.');
    } finally {
      setPending(false);
    }
  }

  const preview = CompanySlug.safeParse(slug.trim());

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center gap-6 px-4 py-8">
      <p className="flex items-center gap-2 self-center text-sm font-medium text-muted-foreground">
        <Building2Icon aria-hidden className="size-4" />
        ODRCOM Residência
      </p>
      {mode === 'signup' ? (
        <CompanySignup onBack={() => setMode('enter')} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              <h1 className="font-heading text-xl font-medium">
                {unknownSlug ? 'Empresa não encontrada' : 'Acessar uma empresa'}
              </h1>
            </CardTitle>
            <CardDescription>
              {unknownSlug ? (
                <>
                  Não existe uma empresa com o endereço <strong>{unknownSlug}</strong>, ou ela não
                  está disponível. Confira o endereço ou informe outro abaixo.
                </>
              ) : (
                'Informe o endereço da empresa com a qual deseja falar.'
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <form
              className="flex flex-col gap-4"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void enter();
              }}
            >
              <Field data-invalid={error ? true : undefined}>
                <FieldLabel htmlFor="company">Endereço da empresa</FieldLabel>
                <Input
                  id="company"
                  value={slug}
                  onChange={(event) => {
                    setSlug(event.target.value);
                    setError('');
                  }}
                  placeholder="minha-empresa"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoFocus
                  disabled={pending}
                  aria-invalid={error ? true : undefined}
                  aria-describedby="company-hint"
                />
                {error ? (
                  <FieldError id="company-hint">{error}</FieldError>
                ) : (
                  <FieldDescription id="company-hint">
                    {preview.success ? (
                      <>
                        Você será levado a{' '}
                        <span className="font-mono text-foreground">
                          {companyBasepath(preview.data)}/
                        </span>
                      </>
                    ) : (
                      'Letras minúsculas, números e hífens, como aparece no link da empresa.'
                    )}
                  </FieldDescription>
                )}
              </Field>
              <Button disabled={pending} type="submit" size="lg" className="w-full">
                {pending ? 'Acessando…' : 'Continuar'}
              </Button>
            </form>
            <div className="border-t pt-4 text-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => setMode('signup')}
              >
                Cadastrar nova empresa
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      {back && mode === 'enter' && (
        <a
          href={`${companyBasepath(back)}/`}
          className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'self-center' })}
        >
          <ArrowLeftIcon aria-hidden />
          Voltar para {back}
        </a>
      )}
    </main>
  );
}
