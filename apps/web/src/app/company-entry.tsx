import { AuthSessionResponse, COMPANY_HEADER_NAME, CompanySlug } from '@residencia/contracts';
import { useState } from 'react';

import { PageHeading } from '@/components/page-heading';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDocumentTitle } from '@/lib/document-title';
import { companyBasepath, companyFromPath } from '@/lib/company';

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
  useDocumentTitle(unknownSlug ? 'Empresa não encontrada' : 'Acessar uma empresa');
  const [slug, setSlug] = useState('');
  const back = unknownSlug ? null : previousCompany();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function enter() {
    const parsed = CompanySlug.safeParse(slug.trim());
    if (!parsed.success) {
      setError('Informe o endereço da empresa: 3 a 40 letras minúsculas, números ou hífens.');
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

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center gap-6 px-4 py-8">
      {unknownSlug ? (
        <>
          <PageHeading
            title="Empresa não encontrada"
            description={
              <>
                Não existe uma empresa com o endereço <strong>{unknownSlug}</strong>, ou ela não
                está disponível. Confira o endereço ou informe outro abaixo.
              </>
            }
          />
        </>
      ) : (
        <>
          <PageHeading
            title="Acessar uma empresa"
            description="Informe o endereço da empresa com a qual deseja falar."
          />
        </>
      )}
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void enter();
        }}
      >
        <label htmlFor="company">Endereço da empresa</label>
        <Input
          id="company"
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          placeholder="minha-empresa"
          autoComplete="off"
          disabled={pending}
        />
        {error && <p role="alert">{error}</p>}
        <Button disabled={pending} type="submit">
          {pending ? 'Acessando…' : 'Continuar'}
        </Button>
      </form>
      {back && (
        <a href={`${companyBasepath(back)}/`} className="underline underline-offset-4">
          Voltar para {back}
        </a>
      )}
    </main>
  );
}
