import { Link, useNavigate } from '@tanstack/react-router';

import { PageHeading } from '@/components/page-heading';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { KeyLoginForm } from '@/features/auth/components/key-login-form';

export function KeyLoginPage() {
  const navigate = useNavigate();

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <PageHeading title="Informar código de acesso" />
      <Card>
        <CardContent className="flex flex-col gap-4">
          <KeyLoginForm
            onSuccess={(_account, ticketId, notFoundCode, lookupFailedCode) => {
              if (ticketId) {
                void navigate({ to: '/reclamacoes/$ticketId', params: { ticketId } });
              } else if (notFoundCode) {
                void navigate({
                  to: '/reclamacoes',
                  search: { codigoNaoEncontrado: notFoundCode },
                });
              } else if (lookupFailedCode) {
                void navigate({
                  to: '/reclamacoes',
                  search: { erroConsultaCodigo: lookupFailedCode },
                });
              } else {
                void navigate({ to: '/' });
              }
            }}
          />
          <div className="flex flex-col items-start gap-1">
            <Link to="/anonimo" className={buttonVariants({ variant: 'link' })}>
              Continuar sem login
            </Link>
            <Link to="/entrar" className={buttonVariants({ variant: 'link' })}>
              Entrar com e-mail
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
