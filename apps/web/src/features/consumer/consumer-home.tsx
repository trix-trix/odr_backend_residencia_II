import { useQueries } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArchiveIcon,
  ArrowRightIcon,
  CircleCheckIcon,
  ClipboardListIcon,
  FilePlus2Icon,
  HourglassIcon,
  KeyRoundIcon,
  ShieldCheckIcon,
} from 'lucide-react';
import type {
  AccountResponse,
  TicketListQuery,
  TicketPage,
  TicketStatus,
  TicketSummary,
} from '@residencia/contracts';

import { MetricCard } from '@/components/metric-card';
import { QueryError } from '@/components/query-error';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { listTicketAgreements } from '@/features/mediation/api';
import { mediationKeys } from '@/features/mediation/queries';
import { mediationEnabled } from '@/lib/features';
import { RecentNotifications } from '@/features/notifications/components/recent-notifications';
import { getTicketSatisfaction, listTickets } from '@/features/tickets/api';
import { StatusBadge } from '@/features/tickets/components/status-badge';
import { ticketKeys, useMyTickets } from '@/features/tickets/queries';
import { formatDate } from '@/lib/format';
import { ticketStatusLabels } from '@/lib/labels';

import { awaitsConsumer } from './followups';
import { activeStatuses } from './ticket-groups';

const metrics = [
  { group: 'all', label: 'Total de atendimentos', icon: ClipboardListIcon, tone: 'neutral' },
  { group: 'active', label: 'Em andamento', icon: HourglassIcon, tone: 'active' },
  { group: 'RESOLVED', label: 'Resolvidos', icon: CircleCheckIcon, tone: 'success' },
  { group: 'CLOSED', label: 'Encerrados', icon: ArchiveIcon, tone: 'neutral' },
] as const;

const countedStatuses = [...activeStatuses, 'RESOLVED', 'CLOSED'] as const;

const countQueries: Partial<TicketListQuery>[] = countedStatuses.map((status) => ({
  status,
  page: 1,
  pageSize: 1,
}));

export function ConsumerHome({ account }: { account: AccountResponse }) {
  return account.anonymous ? <AnonymousHome /> : <IdentifiedHome account={account} />;
}

function IdentifiedHome({ account }: { account: AccountResponse }) {
  const recent = useMyTickets({ page: 1, pageSize: 5 });
  const counts = useQueries({
    queries: countQueries.map((query) => ({
      queryKey: ticketKeys.list(query),
      queryFn: () => listTickets(query),
      select: (result: TicketPage) => result.pagination.total,
    })),
  });
  const firstName = account.name?.trim().split(/\s+/)[0];
  const active = counts.slice(0, activeStatuses.length);
  const activeTotal = active.every((query) => query.data !== undefined)
    ? active.reduce((sum, query) => sum + (query.data ?? 0), 0)
    : undefined;
  const values = [
    recent.data?.pagination.total,
    activeTotal,
    counts.at(-2)?.data,
    counts.at(-1)?.data,
  ];
  const failed = [
    recent.isError,
    active.some((query) => query.isError),
    counts.at(-2)?.isError,
    counts.at(-1)?.isError,
  ];

  return (
    <div className="consumer-stack">
      <section className="consumer-welcome" aria-label="Boas-vindas">
        <div className="min-w-0">
          <p className="consumer-eyebrow">Área do consumidor</p>
          <h1>{firstName ? `Olá, ${firstName}` : 'Olá'}</h1>
          <p>Acompanhe seus atendimentos e fique por dentro das atualizações dos seus casos.</p>
          <Link
            to="/reclamacoes/nova"
            aria-label="Registrar nova reclamação"
            className={buttonVariants({ className: 'consumer-welcome-action' })}
          >
            <FilePlus2Icon aria-hidden /> Nova reclamação
          </Link>
        </div>
      </section>

      <section aria-label="Indicadores de atendimentos" className="consumer-metrics">
        {metrics.map(({ group, label, icon, tone }, index) => (
          <MetricCard
            key={group}
            label={label}
            value={values[index] ?? '—'}
            icon={icon}
            tone={tone}
            loading={values[index] === undefined && !failed[index]}
            render={
              <Link
                aria-label={values[index] === undefined ? label : `${values[index]} ${label}`}
                to="/reclamacoes"
                search={group === 'all' ? {} : { situacao: group }}
              />
            }
          />
        ))}
        {counts.some((query) => query.isError) ? (
          <Button
            variant="outline"
            className="justify-self-start"
            onClick={() => {
              for (const query of counts) if (query.isError) void query.refetch();
            }}
          >
            Atualizar indicadores
          </Button>
        ) : null}
      </section>

      <StatusDistribution values={counts.map((query) => query.data)} />

      <ConsumerFollowups tickets={recent.data?.data} />

      <div className="consumer-dashboard-grid">
        <section
          className="consumer-surface consumer-dashboard-panel"
          aria-labelledby="recent-cases"
        >
          <header className="consumer-panel-header">
            <h2 id="recent-cases">Meus atendimentos recentes</h2>
            <Link to="/reclamacoes" className="consumer-text-link">
              Ver todos os atendimentos
            </Link>
          </header>
          {recent.isPending ? (
            <Skeleton className="m-5 h-24" />
          ) : recent.isError ? (
            <div className="p-5">
              <QueryError
                message="Não foi possível carregar seus atendimentos."
                onRetry={() => void recent.refetch()}
              />
            </div>
          ) : recent.data.data.length ? (
            <ul className="consumer-dashboard-list">
              {recent.data.data.map((ticket) => (
                <li key={ticket.id}>
                  <TicketRow ticket={ticket} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="consumer-empty">
              <span className="consumer-icon">
                <ClipboardListIcon aria-hidden />
              </span>
              <h3>Seu primeiro atendimento começa aqui</h3>
              <p>Registre o que aconteceu para que a empresa possa analisar seu caso.</p>
            </div>
          )}
        </section>

        <RecentNotifications />
      </div>
    </div>
  );
}

/** Share of each status among the consumer's tickets, from the same counts the cards use. */
function StatusDistribution({ values }: { values: readonly (number | undefined)[] }) {
  if (values.some((value) => value === undefined)) return null;
  const rows = countedStatuses
    .map((status, index) => ({ status, count: values[index] ?? 0 }))
    .filter(({ count }) => count > 0);
  if (rows.length === 0) return null;
  return (
    <figure className="consumer-surface consumer-distribution">
      <figcaption>Distribuição por situação</figcaption>
      <div className="consumer-distribution-bar" aria-hidden>
        {rows.map(({ status, count }) => (
          <span key={status} style={{ flexGrow: count, backgroundColor: statusColor(status) }} />
        ))}
      </div>
      <ul className="consumer-distribution-legend">
        {rows.map(({ status, count }) => (
          <li key={status}>
            <i aria-hidden style={{ backgroundColor: statusColor(status) }} />
            {ticketStatusLabels[status]}
            <strong>{count}</strong>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function statusColor(status: TicketStatus): string {
  return `var(--chart-status-${status.toLowerCase().replaceAll('_', '-')})`;
}

/** An anonymous access files a single ticket, so the page centres on that one case. */
function AnonymousHome() {
  const recent = useMyTickets({ page: 1, pageSize: 1 });
  const ticket = recent.data?.data[0];
  const canCreate = recent.data?.pagination.total === 0;

  return (
    <div className="consumer-stack">
      <section className="consumer-welcome" aria-label="Boas-vindas">
        <div className="min-w-0">
          <p className="consumer-eyebrow">Área do consumidor</p>
          <h1>Acesso anônimo</h1>
          <p>
            Acompanhe a reclamação vinculada ao seu código. Cada acesso anônimo permite um único
            registro.
          </p>
          {canCreate ? (
            <Link
              to="/reclamacoes/nova"
              aria-label="Registrar nova reclamação"
              className={buttonVariants({ className: 'consumer-welcome-action' })}
            >
              <FilePlus2Icon aria-hidden /> Nova reclamação
            </Link>
          ) : ticket ? (
            <Link
              to="/reclamacoes/$ticketId"
              params={{ ticketId: ticket.id }}
              className={buttonVariants({ className: 'consumer-welcome-action' })}
            >
              Abrir minha reclamação <ArrowRightIcon aria-hidden />
            </Link>
          ) : null}
        </div>
      </section>

      <ConsumerFollowups tickets={recent.data?.data} />

      <div className="consumer-dashboard-grid">
        <div className="consumer-stack">
          <section
            className="consumer-surface consumer-dashboard-panel"
            aria-labelledby="recent-cases"
          >
            <header className="consumer-panel-header">
              <h2 id="recent-cases">Minha reclamação</h2>
              <Link to="/reclamacoes" className="consumer-text-link">
                Ver minha reclamação
              </Link>
            </header>
            {recent.isPending ? (
              <Skeleton className="m-5 h-24" />
            ) : recent.isError ? (
              <div className="p-5">
                <QueryError
                  message="Não foi possível carregar sua reclamação."
                  onRetry={() => void recent.refetch()}
                />
              </div>
            ) : ticket ? (
              <TicketRow ticket={ticket} />
            ) : (
              <div className="consumer-empty">
                <span className="consumer-icon">
                  <ShieldCheckIcon aria-hidden />
                </span>
                <h3>Nenhuma reclamação registrada ainda</h3>
                <p>Use “Nova reclamação” para registrar o seu único caso neste acesso.</p>
              </div>
            )}
          </section>
          <aside className="consumer-surface consumer-anonymous-note" aria-label="Como acompanhar">
            <KeyRoundIcon aria-hidden className="size-4 shrink-0" />
            <p>
              Guarde o código de acesso que você recebeu: é com ele que você volta a esta área. As
              respostas da empresa chegam em Notificações recentes.
            </p>
          </aside>
        </div>

        <RecentNotifications />
      </div>
    </div>
  );
}

function TicketRow({ ticket }: { ticket: TicketSummary }) {
  return (
    <Link
      to="/reclamacoes/$ticketId"
      params={{ ticketId: ticket.id }}
      className="consumer-dashboard-row"
    >
      <div className="min-w-0">
        <span className="consumer-case-code">{ticket.trackingCode}</span>
        <p className="line-clamp-2 font-semibold wrap-anywhere">{ticket.problem}</p>
        <p className="consumer-caption">
          {ticket.categoryName} · {formatDate(ticket.createdAt)}
        </p>
      </div>
      <StatusBadge status={ticket.status} />
      <ArrowRightIcon className="size-4 shrink-0" aria-hidden />
    </Link>
  );
}

function ConsumerFollowups({ tickets = [] }: { tickets?: readonly TicketSummary[] }) {
  const eligible = tickets.filter(
    (ticket) => ticket.status === 'RESOLVED' || ticket.status === 'CLOSED',
  );
  const inMediation = mediationEnabled()
    ? tickets.filter((ticket) => ticket.status === 'IN_MEDIATION')
    : [];
  const surveys = useQueries({
    queries: eligible.map((ticket) => ({
      queryKey: ticketKeys.satisfaction(ticket.id),
      queryFn: () => getTicketSatisfaction(ticket.id),
    })),
  });
  const agreements = useQueries({
    queries: inMediation.map((ticket) => ({
      queryKey: mediationKeys.agreements(ticket.id),
      queryFn: () => listTicketAgreements(ticket.id),
    })),
  });
  const pending = [
    ...eligible
      .filter((_, index) => surveys[index]?.data?.status === 'PENDING')
      .map((ticket) => ({ ticket, label: 'Responder pesquisa de satisfação' })),
    ...inMediation
      .filter((_, index) => agreements[index]?.data?.some(awaitsConsumer))
      .map((ticket) => ({ ticket, label: 'Revisar proposta de acordo' })),
  ];
  if (pending.length === 0) return null;
  return (
    <section className="consumer-surface" aria-labelledby="consumer-followups">
      <header className="consumer-panel-header">
        <h2 id="consumer-followups">Pendências nos atendimentos recentes</h2>
      </header>
      <ul className="consumer-dashboard-list consumer-followups">
        {pending.map(({ ticket, label }) => (
          <li key={ticket.id}>
            <Link
              to="/reclamacoes/$ticketId"
              params={{ ticketId: ticket.id }}
              className="consumer-dashboard-row"
            >
              <span className="min-w-0">
                <span className="consumer-case-code">{ticket.trackingCode}</span>
                <span className="block font-semibold">{label}</span>
              </span>
              <ArrowRightIcon aria-hidden className="size-4" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
