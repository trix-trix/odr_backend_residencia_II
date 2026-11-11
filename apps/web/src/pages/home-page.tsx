import { Link } from '@tanstack/react-router';

import type { AccountResponse } from '@residencia/contracts';

import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/features/auth/queries';

export function HomePage() {
  const { data: session } = useSession();

  if (!session) return <HomeSkeleton />;
  if (session.authenticated && session.account) return <SignedInHome account={session.account} />;
  return <VisitorHome />;
}

function HomeSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}

function VisitorHome() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-medium">Resolva seu conflito com segurança</h1>
        <p className="text-muted-foreground">
          Registre uma reclamação com ou sem login e acompanhe o andamento em um só lugar.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-medium">Registrar uma reclamação</h2>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Sem login, você recebe uma chave para acompanhar seu caso.
            </p>
            <Link to="/anonimo" className={buttonVariants()}>
              Continuar sem login
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-medium">Acompanhar com a chave</h2>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Já registrou um caso sem login? Use a chave que recebeu.
            </p>
            <Link to="/chave" className={buttonVariants({ variant: 'outline' })}>
              Informar chave de acesso
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-medium">Tenho conta</h2>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Entre para ver e acompanhar suas reclamações.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link to="/entrar" className={buttonVariants()}>
                Entrar
              </Link>
              <Link to="/cadastro" className={buttonVariants({ variant: 'outline' })}>
                Criar conta
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      <DemoLink />
    </div>
  );
}

function SignedInHome({ account }: { account: AccountResponse }) {
  const firstName = account.name?.split(' ')[0];
  const title = account.anonymous ? 'Acesso anônimo' : firstName ? `Olá, ${firstName}` : 'Olá';

  return (
    <div className="flex flex-col gap-8">
      <h1 className="font-heading text-2xl font-medium">{title}</h1>

      <Card>
        <CardHeader>
          <h2 className="font-heading text-base font-medium">Suas reclamações</h2>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">Acompanhe seus casos ou registre um novo.</p>
          <div className="flex flex-wrap gap-2">
            <Link to="/reclamacoes" className={buttonVariants({ variant: 'outline' })}>
              Ver minhas reclamações
            </Link>
            <Link to="/reclamacoes/nova" className={buttonVariants()}>
              Registrar nova reclamação
            </Link>
          </div>
        </CardContent>
      </Card>

      <DemoLink />
    </div>
  );
}

/** Temporary: the screens built before the router are reached from here until they are migrated. */
function DemoLink() {
  if (!import.meta.env.DEV) return null;
  return (
    <p className="text-sm">
      <Link to="/demo" className="text-muted-foreground underline underline-offset-4">
        Ver protótipo (demonstração)
      </Link>
    </p>
  );
}
