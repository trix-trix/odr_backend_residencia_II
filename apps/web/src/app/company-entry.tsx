import { AuthSessionResponse, COMPANY_HEADER_NAME, CompanySlug } from '@residencia/contracts';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  Building2Icon,
  HandshakeIcon,
  ListChecksIcon,
  MessagesSquareIcon,
  ShieldCheckIcon,
} from 'lucide-react';
import { useState } from 'react';

import {
  PortalArtwork,
  PublicAuthPanel,
  PublicMark,
  Wordmark,
} from '@/components/public/public-ui';
import { ThemeToggle } from '@/components/theme/theme-toggle';
import { Button, buttonVariants } from '@/components/ui/button';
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

const benefits = [
  {
    title: 'Comunicação direta',
    description: 'Troque mensagens com a empresa pelo portal.',
    icon: MessagesSquareIcon,
  },
  {
    title: 'Acompanhamento',
    description: 'Consulte o andamento e o histórico do caso.',
    icon: ListChecksIcon,
  },
  {
    title: 'Privacidade',
    description: 'Registre sem informar seus dados pessoais, se preferir.',
    icon: ShieldCheckIcon,
  },
  {
    title: 'Resolução e mediação',
    description: 'Dialogue com a empresa para buscar uma solução.',
    icon: HandshakeIcon,
  },
];

/** `unknownSlug` is a company the address named and the API does not know. */
export function CompanyEntry({
  unknownSlug,
  signup = false,
}: {
  unknownSlug?: string;
  signup?: boolean;
}) {
  useDocumentTitle(
    signup
      ? 'Cadastrar nova empresa'
      : unknownSlug
        ? 'Empresa não encontrada'
        : 'Acesse o portal da empresa',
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

  return (
    <div className="public-shell public-platform flex min-h-svh">
      <a href="#conteudo" className="public-skip">
        Ir para o conteúdo
      </a>
      <header className="public-header">
        <div className="public-container public-header-inner">
          <a href="/" className="public-brand public-brand-platform">
            <PublicMark />
            <span>
              <Wordmark /> Residência
            </span>
          </a>
          <div className="flex items-center gap-2">
            {!signup && (
              <a
                href="/cadastro-empresa"
                className={buttonVariants({
                  variant: 'outline',
                  className: 'public-button public-outline',
                })}
              >
                <Building2Icon aria-hidden="true" />
                Cadastrar empresa
              </a>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {signup ? (
          <div className="public-container public-auth-wrap">
            <div className="public-auth public-auth-company public-surface">
              <PublicAuthPanel
                theme="company"
                icon={Building2Icon}
                title="O portal da sua empresa."
                description="Crie seu espaço de atendimento e configure o acesso da sua equipe."
              />
              <CompanySignup onBack={() => window.location.assign('/')} />
            </div>
          </div>
        ) : (
          <>
            <div className="public-dark">
              <div className="public-container public-hero public-platform-hero">
                <section className="public-platform-intro">
                  <p className="public-eyebrow">Resolução de conflitos online</p>
                  <h1>
                    Conectando pessoas. <span>Resolvendo conflitos.</span>
                  </h1>
                  <p className="public-hero-copy">
                    Registre, acompanhe e resolva conflitos entre consumidores e empresas em um
                    ambiente digital.
                  </p>
                  <PortalArtwork theme="platform" className="public-platform-art" />
                </section>
                <section className="public-surface public-entry-card public-form">
                  <div>
                    <span className="public-icon mb-4">
                      <Building2Icon aria-hidden="true" />
                    </span>
                    <h2 className="public-form-title">
                      {unknownSlug ? 'Empresa não encontrada' : 'Acesse o portal da empresa'}
                    </h2>
                    <p className="public-copy mt-2">
                      {unknownSlug ? (
                        <>
                          A empresa <strong>{unknownSlug}</strong> está indisponível. Confira o
                          endereço ou informe outro.
                        </>
                      ) : (
                        'Escolha a empresa com a qual você quer falar.'
                      )}
                    </p>
                  </div>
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
                        disabled={pending}
                        aria-invalid={error ? true : undefined}
                        aria-describedby="company-hint"
                      />
                      {error ? (
                        <FieldError id="company-hint">{error}</FieldError>
                      ) : (
                        <FieldDescription id="company-hint">
                          Use o endereço indicado pela empresa no link do portal de atendimento.
                        </FieldDescription>
                      )}
                    </Field>
                    <Button disabled={pending} type="submit" size="lg" className="w-full">
                      {pending ? 'Acessando…' : 'Acessar portal'}
                      {!pending && <ArrowRightIcon aria-hidden="true" />}
                    </Button>
                  </form>
                  <div className="border-t pt-2 text-sm">
                    <a href="/cadastro-empresa" className="public-link">
                      Cadastrar nova empresa
                    </a>
                    {back && (
                      <a href={`${companyBasepath(back)}/`} className="public-back flex">
                        <ArrowLeftIcon aria-hidden="true" className="size-4" />
                        Voltar para {back}
                      </a>
                    )}
                  </div>
                </section>
              </div>
            </div>
            <section
              className="public-container public-benefits"
              aria-labelledby="platform-benefits"
            >
              <h2 id="platform-benefits" className="public-form-title">
                Do primeiro contato à solução
              </h2>
              <ul className="public-grid">
                {benefits.map(({ title, description, icon: Icon }) => (
                  <li key={title}>
                    <span className="public-icon">
                      <Icon aria-hidden="true" />
                    </span>
                    <h3 className="mt-3 font-semibold">{title}</h3>
                    <p className="public-copy mt-1">{description}</p>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>
      <footer className="public-footer">
        <div className="public-container public-footer-inner">
          <span className="public-footer-brand">
            <PublicMark />
            <span>
              <Wordmark /> Residência
            </span>
          </span>
        </div>
      </footer>
    </div>
  );
}
