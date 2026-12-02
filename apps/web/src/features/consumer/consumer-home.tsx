import { useQueries } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowRightIcon,
  BellIcon,
  CircleCheckIcon,
  ClipboardListIcon,
  ClockIcon,
  FilePlus2Icon,
  FolderClosedIcon,
  ShieldCheckIcon,
} from 'lucide-react';
import type {
  AccountResponse,
  TicketListQuery,
  TicketPage,
  TicketSummary,
} from '@residencia/contracts';

import { PortalArtwork } from '@/components/public/public-ui';
import { QueryError } from '@/components/query-error';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { listTicketAgreements } from '@/features/mediation/api';
import { mediationKeys } from '@/features/mediation/queries';
import { mediationEnabled } from '@/lib/features';
import { notificationTypes } from '@/features/notifications/notification-types';
import { useMarkNotificationRead, useNotifications } from '@/features/notifications/queries';
import { getTicketSatisfaction, listTickets } from '@/features/tickets/api';
import { StatusBadge } from '@/features/tickets/components/status-badge';
import { ticketKeys, useMyTickets } from '@/features/tickets/queries';
import { formatDate, formatDateTime } from '@/lib/format';

import { awaitsConsumer } from './followups';
import { activeStatuses } from './ticket-groups';

const metrics = [
  { group: 'all', label: 'Total de reclamações', icon: ClipboardListIcon, tone: 'blue' },
  { group: 'active', label: 'Em andamento', icon: ClockIcon, tone: 'amber' },
  { group: 'RESOLVED', label: 'Resolvidas', icon: CircleCheckIcon, tone: 'green' },
  { group: 'CLOSED', label: 'Encerradas', icon: FolderClosedIcon, tone: 'slate' },
] as const;

const countQueries: Partial<TicketListQuery>[] = (
  [...activeStatuses, 'RESOLVED', 'CLOSED'] as const
).map((status) => ({ status, page: 1, pageSize: 1 }));

export function ConsumerHome({ account }: { account: AccountResponse }) {
  const anonymous = account.anonymous;
  const recent = useMyTickets({ page: 1, pageSize: anonymous ? 1 : 5 });
  const counts = useQueries({
    queries: countQueries.map((query) => ({
      queryKey: ticketKeys.list(query),
      queryFn: () => listTickets(query),
      select: (result: TicketPage) => result.pagination.total,
      enabled: !anonymous,
    })),
  });
  const notifications = useNotifications({ page: 1, pageSize: 5 });
  const markRead = useMarkNotificationRead();
  const firstName = account.name?.trim().split(/\s+/)[0];
  const total = recent.data?.pagination.total;
  const active = counts.slice(0, activeStatuses.length);
  const activeTotal = active.every((query) => query.data !== undefined)
    ? active.reduce((sum, query) => sum + (query.data ?? 0), 0)
    : undefined;
  const values = [total, activeTotal, counts.at(-2)?.data, counts.at(-1)?.data];
  const existing = recent.data?.data[0];
  const canCreate = !anonymous || total === 0;

  return (
    <div className="consumer-stack">
      <section className="consumer-welcome" aria-label="Boas-vindas">
        <div className="min-w-0">
          <p className="consumer-eyebrow">Área do consumidor</p>
          <h1>{anonymous ? 'Acesso anônimo' : firstName ? `Olá, ${firstName}` : 'Olá'}</h1>
          <p>
            {anonymous
              ? 'Acompanhe a reclamação vinculada ao seu código. Cada acesso anônimo permite um único registro.'
              : 'Acompanhe seus atendimentos e fique por dentro das atualizações dos seus casos.'}
          </p>
          {canCreate ? (
            <Link
              to="/reclamacoes/nova"
              aria-label="Registrar nova reclamação"
              className={buttonVariants({ className: 'consumer-welcome-action' })}
            >
              <FilePlus2Icon aria-hidden /> Nova reclamação
            </Link>
          ) : existing ? (
            <Link
              to="/reclamacoes/$ticketId"
              params={{ ticketId: existing.id }}
              className={buttonVariants({ className: 'consumer-welcome-action' })}
            >
              Abrir minha reclamação <ArrowRightIcon aria-hidden />
            </Link>
          ) : null}
        </div>
        <PortalArtwork
          theme={anonymous ? 'anonymous' : 'portal'}
          className="consumer-welcome-art"
        />
      </section>

      {!anonymous ? (
        <section aria-label="Indicadores de reclamações" className="consumer-metrics">
          {metrics.map(({ group, label, icon: Icon, tone }, index) => (
            <Link
              key={group}
              aria-label={values[index] === undefined ? label : `${values[index]} ${label}`}
              to="/reclamacoes"
              search={group === 'all' ? {} : { situacao: group }}
              className="consumer-surface consumer-metric"
            >
              <span className="consumer-icon" data-tone={tone}>
                <Icon aria-hidden />
              </span>
              <strong>{values[index] ?? '—'}</strong>
              <span>{label}</span>
            </Link>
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
      ) : null}

      <ConsumerFollowups tickets={recent.data?.data} />

      <div className="consumer-dashboard-grid">
        <section
          className="consumer-surface consumer-dashboard-panel"
          aria-labelledby="recent-cases"
        >
          <header className="consumer-panel-header">
            <h2 id="recent-cases">
              {anonymous ? 'Minha reclamação' : 'Meus atendimentos recentes'}
            </h2>
            <Link to="/reclamacoes" className="consumer-text-link">
              {anonymous ? 'Ver minha reclamação' : 'Ver todas as reclamações'}
            </Link>
          </header>
          {recent.isPending ? (
            <Skeleton className="m-5 h-24" />
          ) : recent.isError ? (
            <div className="p-5">
              <QueryError
                message="Não foi possível carregar suas reclamações."
                onRetry={() => void recent.refetch()}
              />
            </div>
          ) : recent.data.data.length ? (
            <ul className="consumer-dashboard-list">
              {recent.data.data.map((ticket) => (
                <li key={ticket.id}>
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
                </li>
              ))}
            </ul>
          ) : (
            <div className="consumer-empty">
              <span className="consumer-icon">
                {anonymous ? <ShieldCheckIcon aria-hidden /> : <ClipboardListIcon aria-hidden />}
              </span>
              <h3>Seu primeiro atendimento começa aqui</h3>
              <p>Registre o que aconteceu para que a empresa possa analisar seu caso.</p>
            </div>
          )}
        </section>

        <section
          className="consumer-surface consumer-dashboard-panel"
          aria-labelledby="recent-notices"
        >
          <header className="consumer-panel-header">
            <h2 id="recent-notices">Notificações recentes</h2>
            <Link to="/notificacoes" className="consumer-text-link">
              Ver central
            </Link>
          </header>
          {notifications.isPending ? (
            <Skeleton className="m-5 h-24" />
          ) : notifications.isError ? (
            <div className="p-5">
              <QueryError
                message="Não foi possível carregar as notificações."
                onRetry={() => void notifications.refetch()}
              />
            </div>
          ) : notifications.data.data.length ? (
            <ul className="consumer-dashboard-list">
              {notifications.data.data.map((item) => {
                const { label, icon: Icon } = notificationTypes[item.type];
                return (
                  <li
                    key={item.id}
                    className="consumer-notice-preview"
                    data-unread={item.readAt === null}
                  >
                    <span className="consumer-icon">
                      <Icon aria-hidden />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <p className="font-semibold">{label}</p>
                      <p className="consumer-caption wrap-anywhere">{item.content}</p>
                      <p className="consumer-caption">
                        <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time> ·{' '}
                        {item.readAt === null ? 'Não lida' : 'Lida'}
                      </p>
                      {item.ticketId ? (
                        <Link
                          to="/reclamacoes/$ticketId"
                          params={{ ticketId: item.ticketId }}
                          className="consumer-text-link"
                          onClick={() => {
                            if (item.readAt === null) markRead.mutate(item.id);
                          }}
                        >
                          Abrir atendimento
                        </Link>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="consumer-empty">
              <span className="consumer-icon">
                <BellIcon aria-hidden />
              </span>
              <h3>Sem notificações recentes</h3>
              <p>As atualizações dos seus atendimentos aparecerão aqui.</p>
            </div>
          )}
        </section>
      </div>
    </div>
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
