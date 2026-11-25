import { Link } from '@tanstack/react-router';
import {
  ArrowRightIcon,
  BarChart3Icon,
  ChevronRightIcon,
  FilePlus2Icon,
  HandshakeIcon,
  HeadsetIcon,
  InboxIcon,
  SettingsIcon,
  type LucideIcon,
} from 'lucide-react';

import type { AccountResponse, TicketSummary } from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { NavCard } from '@/components/nav-card';
import { PageHeading } from '@/components/page-heading';
import { QueryError } from '@/components/query-error';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { adminPermissions } from '@/features/admin/sections';
import { useSession } from '@/features/auth/queries';
import { StatusBadge } from '@/features/tickets/components/status-badge';
import { useMyTickets } from '@/features/tickets/queries';
import { messageForError } from '@/lib/error-messages';
import { formatDateTime } from '@/lib/format';
import { mediationEnabled } from '@/lib/features';
import { hasAnyPermission, hasPermission } from '@/lib/permissions';

const RECENT_TICKETS_PAGE_SIZE = 5;
const COUNT_PAGE_SIZE = 1;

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
              Sem login, você recebe um código ao final para acompanhar seu caso.
            </p>
            <Link to="/anonimo" className={buttonVariants()}>
              Continuar sem login
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-heading text-base font-medium">Acompanhar com código</h2>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Já registrou um caso sem login? Use o código recebido ao final.
            </p>
            <Link to="/chave" className={buttonVariants({ variant: 'outline' })}>
              Informar código de acesso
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

function AnonymousHome() {
  const tickets = useMyTickets({ page: 1, pageSize: 1 });
  const existing = tickets.data?.data[0];

  if (tickets.isPending) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeading
          title="Acesso anônimo"
          description="Registre sua reclamação anônima para receber seu código de acesso."
        />
        <SkeletonGroup label="Carregando sua reclamação…" className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-24 w-full" />
        </SkeletonGroup>
      </div>
    );
  }

  if (tickets.error) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeading
          title="Acesso anônimo"
          description="Acompanhe seu caso ou registre sua reclamação."
        />
        <QueryError
          message={messageForError(
            tickets.error,
            'Não foi possível carregar sua reclamação. Tente de novo.',
          )}
          onRetry={() => void tickets.refetch()}
        />
      </div>
    );
  }

  if (existing) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeading
          title="Acesso anônimo"
          description="Acompanhe a reclamação vinculada ao seu código."
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Link
            to="/reclamacoes/$ticketId"
            params={{ ticketId: existing.id }}
            aria-label="Abrir minha reclamação"
            className="group flex items-start gap-4 rounded-xl border bg-card p-4 text-card-foreground transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
              <InboxIcon aria-hidden className="size-4.5" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 className="font-heading font-medium">{existing.problem}</h2>
              <span className="font-mono text-xs font-semibold text-primary">
                {existing.trackingCode}
              </span>
              <span className="text-sm text-muted-foreground">
                Cada acesso anônimo permite uma única reclamação.
              </span>
            </span>
            <ChevronRightIcon
              aria-hidden
              className="mt-2 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
            />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeading
        title="Acesso anônimo"
        description="Registre sua reclamação anônima para receber seu código de acesso."
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <NavCard
          to="/reclamacoes/nova"
          icon={FilePlus2Icon}
          title="Nova reclamação"
          description="Conte o que aconteceu e receba seu código único ao final."
          label="Registrar nova reclamação"
        />
        <NavCard
          to="/reclamacoes"
          icon={InboxIcon}
          title="Minha reclamação"
          description="Veja o andamento e responda ao seu caso."
          label="Ver minha reclamação"
        />
      </div>
    </div>
  );
}

function SignedInHome({ account }: { account: AccountResponse }) {
  if (
    account.kind === 'EMPLOYEE' &&
    hasAnyPermission(account, ['TICKET_VIEW_ASSIGNED', 'TICKET_VIEW_ALL'])
  ) {
    return <StaffDashboard account={account} />;
  }

  if (account.anonymous) {
    return <AnonymousHome />;
  }

  const firstName = account.name?.split(' ')[0];
  const title = firstName ? `Olá, ${firstName}` : 'Olá';
  const description =
    account.kind === 'CONSUMER'
      ? 'Acompanhe seus casos ou registre um novo.'
      : account.role
        ? `${account.role.name} · O que deseja fazer agora?`
        : 'O que deseja fazer agora?';

  return (
    <div className="flex flex-col gap-8">
      <PageHeading title={title} description={description} />

      <div className="grid gap-3 sm:grid-cols-2">
        {account.kind === 'CONSUMER' && (
          <>
            <NavCard
              to="/reclamacoes/nova"
              icon={FilePlus2Icon}
              title="Nova reclamação"
              description="Conte o que aconteceu e acompanhe a resposta da empresa."
              label="Registrar nova reclamação"
            />
            <NavCard
              to="/reclamacoes"
              icon={InboxIcon}
              title="Minhas reclamações"
              description="Veja o andamento e responda aos seus casos."
              label="Ver minhas reclamações"
            />
          </>
        )}

        {hasAnyPermission(account, ['TICKET_VIEW_ASSIGNED', 'TICKET_VIEW_ALL']) && (
          <NavCard
            to="/atendimentos"
            icon={HeadsetIcon}
            title="Atendimentos"
            description="Acompanhe os casos sob sua responsabilidade."
            label="Abrir atendimentos"
          />
        )}

        {mediationEnabled() && hasPermission(account, 'MEDIATION_CONDUCT') && (
          <NavCard
            to="/mediacoes"
            icon={HandshakeIcon}
            title="Mediações"
            description="Veja as mediações aguardando resposta."
            label="Abrir mediações"
          />
        )}

        {hasPermission(account, 'REPORT_VIEW') && (
          <NavCard
            to="/relatorios"
            icon={BarChart3Icon}
            title="Relatórios"
            description="Acompanhe indicadores de atendimento, acordos e satisfação."
            label="Abrir relatórios"
          />
        )}

        {hasAnyPermission(account, adminPermissions) && (
          <NavCard
            to="/administracao"
            icon={SettingsIcon}
            title="Administração"
            description="Gerencie categorias, setores, equipe e cargos."
            label="Abrir administração"
          />
        )}
      </div>
    </div>
  );
}

function StaffDashboard({ account }: { account: AccountResponse }) {
  const scope = { assigneeId: account.id };
  const recent = useMyTickets({
    ...scope,
    page: 1,
    pageSize: RECENT_TICKETS_PAGE_SIZE,
    sort: '-updatedAt',
  });
  const inService = useMyTickets({
    ...scope,
    page: 1,
    pageSize: COUNT_PAGE_SIZE,
    status: 'IN_SERVICE',
  });
  const inMediation = useMyTickets({
    ...scope,
    page: 1,
    pageSize: COUNT_PAGE_SIZE,
    status: 'IN_MEDIATION',
  });

  const firstName = account.name?.split(' ')[0];
  const description = 'Aqui você pode acompanhar seus atendimentos e conversas.';
  const countError = inService.error ?? inMediation.error;
  const countLoading = inService.isPending || inMediation.isPending;

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <PageHeading
        title={firstName ? `Olá, ${firstName}!` : 'Olá!'}
        description={description}
        actions={
          hasPermission(account, 'REPORT_VIEW') ? (
            <Link to="/relatorios" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              <BarChart3Icon aria-hidden="true" className="size-4" />
              Relatórios
            </Link>
          ) : undefined
        }
      />

      {countLoading ? (
        <div
          aria-label="Carregando resumo dos atendimentos"
          aria-busy="true"
          className="grid gap-4 sm:grid-cols-2"
        >
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : countError ? (
        <QueryError
          message={messageForError(
            countError,
            'Não foi possível carregar o resumo dos atendimentos. Tente de novo.',
          )}
          onRetry={() => {
            void Promise.all([inService.refetch(), inMediation.refetch()]);
          }}
        />
      ) : (
        <section aria-label="Resumo dos atendimentos" className="grid gap-4 sm:grid-cols-2">
          <StaffMetricCard
            title="Em atendimento"
            value={inService.data?.pagination.total ?? 0}
            detail="Status registrado no chamado"
            icon={HeadsetIcon}
            tone="blue"
          />
          <StaffMetricCard
            title="Em mediação"
            value={inMediation.data?.pagination.total ?? 0}
            detail="Status registrado no chamado"
            icon={HandshakeIcon}
            tone="cyan"
          />
        </section>
      )}

      <section aria-labelledby="recent-tickets-title" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="recent-tickets-title" className="text-lg font-semibold">
              Meus atendimentos
            </h2>
            <p className="text-sm text-muted-foreground">
              Ordenados pela data da última atualização.
            </p>
          </div>
          <Link
            to="/atendimentos"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Ver todos <ArrowRightIcon aria-hidden="true" className="size-4" />
          </Link>
        </div>

        <RecentAssignedTickets
          tickets={recent.data?.data ?? []}
          loading={recent.isPending}
          error={
            recent.error
              ? messageForError(
                  recent.error,
                  'Não foi possível carregar os atendimentos recentes. Tente de novo.',
                )
              : null
          }
          onRetry={() => void recent.refetch()}
        />
      </section>
    </div>
  );
}

function StaffMetricCard({
  title,
  value,
  detail,
  icon: Icon,
  tone,
}: {
  title: string;
  value: number;
  detail: string;
  icon: LucideIcon;
  tone: 'blue' | 'cyan';
}) {
  return (
    <Card className="border-border/80 bg-card shadow-sm">
      <CardHeader className="flex items-center justify-between gap-3 pb-2">
        <h2 className="font-heading text-sm font-medium text-muted-foreground">{title}</h2>
        <span
          className={
            tone === 'blue'
              ? 'flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary'
              : 'flex size-10 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300'
          }
        >
          <Icon aria-hidden="true" className="size-4" />
        </span>
      </CardHeader>
      <CardContent className="flex items-end justify-between gap-2">
        <p className="text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
        <p className="max-w-40 text-right text-xs text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  );
}

function RecentAssignedTickets({
  tickets,
  loading,
  error,
  onRetry,
}: {
  tickets: readonly TicketSummary[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  return (
    <Card className="overflow-hidden border-border/80 bg-card shadow-sm">
      {loading ? (
        <SkeletonGroup label="Carregando seus atendimentos…" className="flex flex-col divide-y">
          {[0, 1, 2].map((row) => (
            <div key={row} className="grid gap-3 px-4 py-4 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((column) => (
                <Skeleton key={column} className="h-4 w-4/5" />
              ))}
            </div>
          ))}
        </SkeletonGroup>
      ) : error ? (
        <CardContent className="p-4 sm:p-6">
          <QueryError message={error} onRetry={onRetry} />
        </CardContent>
      ) : tickets.length === 0 ? (
        <Empty className="border-0 py-10">
          <EmptyDescription>Você não tem atendimentos atribuídos.</EmptyDescription>
        </Empty>
      ) : (
        <>
          <div className="hidden grid-cols-[minmax(8rem,0.9fr)_minmax(0,2fr)_minmax(8rem,1fr)_minmax(10rem,1fr)] gap-4 border-b bg-muted/40 px-4 py-3 text-xs font-medium text-muted-foreground lg:grid">
            <span>Protocolo</span>
            <span>Assunto</span>
            <span>Status</span>
            <span>Atualizado</span>
          </div>
          <ul className="divide-y">
            {tickets.map((ticket) => (
              <li key={ticket.id}>
                <Link
                  to="/reclamacoes/$ticketId"
                  params={{ ticketId: ticket.id }}
                  aria-label={`Abrir atendimento ${ticket.trackingCode}: ${ticket.problem}`}
                  className="grid gap-3 px-4 py-4 transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none lg:grid-cols-[minmax(8rem,0.9fr)_minmax(0,2fr)_minmax(8rem,1fr)_minmax(10rem,1fr)] lg:items-center"
                >
                  <span className="flex min-w-0 flex-col gap-1 lg:block">
                    <span className="text-xs text-muted-foreground lg:hidden">Protocolo</span>
                    <span className="font-mono text-xs font-semibold text-primary">
                      {ticket.trackingCode}
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="text-xs text-muted-foreground lg:hidden">Assunto</span>
                    <span className="break-words text-sm font-medium leading-snug">
                      {ticket.problem}
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-col items-start gap-1 lg:block">
                    <span className="text-xs text-muted-foreground lg:hidden">Status</span>
                    <StatusBadge status={ticket.status} />
                  </span>
                  <span className="flex min-w-0 flex-col gap-1 lg:block">
                    <span className="text-xs text-muted-foreground lg:hidden">Atualizado</span>
                    <time dateTime={ticket.updatedAt} className="text-sm text-muted-foreground">
                      {formatDateTime(ticket.updatedAt)}
                    </time>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
