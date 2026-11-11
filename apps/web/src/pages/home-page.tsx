import { Link } from '@tanstack/react-router';

import type { AccountResponse } from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { PageHeading } from '@/components/page-heading';
import { QueryError } from '@/components/query-error';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { adminPermissions } from '@/features/admin/sections';
import { useSession } from '@/features/auth/queries';
import { messageForError } from '@/lib/error-messages';
import { hasAnyPermission, hasPermission } from '@/lib/permissions';

export function HomePage() {
  const { data: session, error, refetch } = useSession();

  if (!session && error) {
    return (
      <QueryError
        message={messageForError(error, 'Não foi possível carregar a página. Tente de novo.')}
        onRetry={() => void refetch()}
      />
    );
  }
  if (!session) return <HomeSkeleton />;
  if (session.authenticated && session.account) return <SignedInHome account={session.account} />;
  return <VisitorHome />;
}

function HomeSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-4">
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-32 w-full" />
    </SkeletonGroup>
  );
}

function VisitorHome() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeading
        title="Resolva seu conflito com segurança"
        description="Registre uma reclamação com ou sem login e acompanhe o andamento em um só lugar."
      />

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
    </div>
  );
}

function SignedInHome({ account }: { account: AccountResponse }) {
  const firstName = account.name?.split(' ')[0];
  const title = account.anonymous ? 'Acesso anônimo' : firstName ? `Olá, ${firstName}` : 'Olá';

  return (
    <div className="flex flex-col gap-8">
      <PageHeading title={title} />

      {account.kind === 'CONSUMER' && (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-medium">Suas reclamações</h2>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Acompanhe seus casos ou registre um novo.
            </p>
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
      )}

      {hasAnyPermission(account, ['TICKET_VIEW_ASSIGNED', 'TICKET_VIEW_ALL']) && (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-medium">Atendimentos</h2>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Acompanhe os casos sob sua responsabilidade.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link to="/atendimentos" className={buttonVariants()}>
                Abrir atendimentos
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {hasPermission(account, 'MEDIATION_CONDUCT') && (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-medium">Mediações</h2>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">Veja as mediações aguardando resposta.</p>
            <div className="flex flex-wrap gap-2">
              <Link to="/mediacoes" className={buttonVariants()}>
                Abrir mediações
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {hasAnyPermission(account, adminPermissions) && (
        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-medium">Administração</h2>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Gerencie categorias, setores, equipe e cargos.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link to="/administracao" className={buttonVariants()}>
                Abrir administração
              </Link>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
