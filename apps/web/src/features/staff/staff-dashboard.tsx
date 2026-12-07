import { useQueries } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowRightIcon,
  BarChart3Icon,
  ClipboardListIcon,
  HandshakeIcon,
  HeadsetIcon,
  InboxIcon,
} from 'lucide-react';
import type { AccountResponse, TicketSummary } from '@residencia/contracts';

import { NavCard } from '@/components/nav-card';
import { PortalArtwork } from '@/components/public/public-ui';
import { QueryError } from '@/components/query-error';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { adminSections } from '@/features/admin/sections';
import { listTicketAgreements } from '@/features/mediation/api';
import { mediationKeys } from '@/features/mediation/queries';
import { useAssignees } from '@/features/catalog/queries';
import { RecentNotifications } from '@/features/notifications/components/recent-notifications';
import { PriorityBadge, StatusBadge } from '@/features/tickets/components/status-badge';
import { SlaBadge } from '@/features/tickets/components/sla-badge';
import { useMyTickets } from '@/features/tickets/queries';
import { formatDateTime } from '@/lib/format';
import { mediationEnabled } from '@/lib/features';
import { hasAnyPermission, hasPermission } from '@/lib/permissions';

import { canUseWideQueue, staffQueueScopeLabel } from './scope';

export function StaffDashboard({ account }: { account: AccountResponse }) {
  const canView = hasAnyPermission(account, ['TICKET_VIEW_ASSIGNED', 'TICKET_VIEW_ALL']);
  const canReport = hasPermission(account, 'REPORT_VIEW');
  const firstName = account.name?.trim().split(/\s+/)[0];
  const canMediate = mediationEnabled() && hasPermission(account, 'MEDIATION_CONDUCT');
  const settings = adminSections.filter(({ permission }) => hasPermission(account, permission));
  return (
    <div className="consumer-stack">
      <section className="consumer-welcome" aria-label="Boas-vindas">
        <div className="min-w-0">
          <p className="consumer-eyebrow">Área de funcionários</p>
          <h1>{firstName ? `Olá, ${firstName}!` : 'Olá!'}</h1>
          <p>
            {canView
              ? staffQueueScopeLabel(account)
              : (account.role?.name ?? 'Acompanhe as atividades da sua empresa.')}
          </p>
          {canView ? (
            <Link
              to="/atendimentos"
              className={buttonVariants({ className: 'consumer-welcome-action' })}
            >
              Abrir atendimentos <ArrowRightIcon aria-hidden />
            </Link>
          ) : canReport ? (
            <Link
              to="/relatorios"
              className={buttonVariants({ className: 'consumer-welcome-action' })}
            >
              Relatórios <BarChart3Icon aria-hidden />
            </Link>
          ) : null}
        </div>
        <PortalArtwork theme="staff" className="consumer-welcome-art" />
      </section>
      {canView ? <StaffOverview account={account} /> : <RecentNotifications />}
      {(canMediate || canReport || settings.length > 0) && (
        <section
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
          aria-label="Atalhos de trabalho"
        >
          {canMediate && (
            <NavCard
              to="/mediacoes"
              icon={HandshakeIcon}
              title="Mediações"
              label="Abrir mediações"
              description="Acompanhe propostas e mediações autorizadas."
            />
          )}
          {canReport && (
            <NavCard
              to="/relatorios"
              icon={BarChart3Icon}
              title="Relatórios"
              label="Abrir relatórios"
              description="Consulte indicadores e a distribuição dos chamados."
            />
          )}
          {settings.length > 0 && (
            <NavCard
              to="/administracao"
              icon={ClipboardListIcon}
              title="Administração"
              label="Abrir administração"
              description="Acesse as configurações disponíveis para o seu perfil."
            />
          )}
        </section>
      )}
    </div>
  );
}

function StaffOverview({ account }: { account: AccountResponse }) {
  const wide = canUseWideQueue(account);
  const scope = { assigneeId: wide ? undefined : account.id };
  const recent = useMyTickets({ ...scope, page: 1, pageSize: 5, sort: '-updatedAt' });
  const submitted = useMyTickets({ ...scope, page: 1, pageSize: 1, status: 'SUBMITTED' });
  const service = useMyTickets({ ...scope, page: 1, pageSize: 1, status: 'IN_SERVICE' });
  const mediation = useMyTickets({ ...scope, page: 1, pageSize: 1, status: 'IN_MEDIATION' });
  const assignees = useAssignees(hasAnyPermission(account, ['TICKET_ASSIGN', 'STAFF_VIEW']));
  const names = new Map(assignees.data?.map(({ id, name }) => [id, name]));
  const rows = recent.data?.data ?? [];
  const metrics = [
    { title: 'Total de chamados', query: recent, icon: InboxIcon, tone: 'slate' },
    { title: 'Aguardando triagem', query: submitted, icon: ClipboardListIcon, tone: 'amber' },
    { title: 'Em atendimento', query: service, icon: HeadsetIcon, tone: 'blue' },
    { title: 'Em mediação', query: mediation, icon: HandshakeIcon, tone: 'green' },
  ] as const;
  const agreements = useQueries({
    queries: rows.map((ticket) => ({
      queryKey: mediationKeys.agreements(ticket.id),
      queryFn: () => listTicketAgreements(ticket.id),
      enabled:
        mediationEnabled() &&
        hasPermission(account, 'MEDIATION_FORMALIZE') &&
        ticket.status === 'IN_MEDIATION',
    })),
  });
  const attention = rows.flatMap((ticket, index) => {
    if (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') return [];
    const pendingCompany = agreements[index]?.data?.some(
      (agreement) =>
        agreement.status === 'PENDING' &&
        agreement.acceptances.some(
          (acceptance) => acceptance.party === 'COMPANY' && acceptance.accepted === null,
        ),
    );
    const reasons = [
      ticket.status === 'SUBMITTED' && 'Aguardando triagem',
      ticket.assigneeId === null && 'Sem responsável',
      ticket.priority === 'HIGH' && 'Prioridade alta',
      ticket.slaStatus === 'DUE_TODAY' && 'SLA vence hoje',
      ticket.slaStatus === 'OVERDUE' && 'SLA vencido',
      pendingCompany && 'Proposta aguarda assinatura da empresa',
    ].filter(Boolean);
    return reasons.length ? [{ ticket, reasons }] : [];
  });
  return (
    <>
      <section aria-label="Resumo dos atendimentos" className="consumer-metrics">
        {metrics.map(({ title, query, tone, icon: Icon }) => (
          <article className="consumer-surface consumer-metric" key={title}>
            <span className="consumer-icon" data-tone={tone}>
              <Icon aria-hidden />
            </span>
            {query.isPending ? (
              <Skeleton className="h-7 w-10" />
            ) : (
              <strong>{query.isError ? '—' : (query.data?.pagination.total ?? '—')}</strong>
            )}
            <h2>{title}</h2>
            {query.isError && query !== recent && (
              <button
                type="button"
                className="consumer-text-link w-fit"
                onClick={() => void query.refetch()}
              >
                Tentar de novo
              </button>
            )}
          </article>
        ))}
      </section>
      {attention.length > 0 && (
        <section className="consumer-surface">
          <header className="consumer-panel-header">
            <h2>Atenção nos atendimentos recentes</h2>
          </header>
          <ul className="consumer-dashboard-list consumer-followups">
            {attention.map(({ ticket, reasons }) => (
              <li key={ticket.id}>
                <Link
                  className="consumer-dashboard-row"
                  to="/reclamacoes/$ticketId"
                  params={{ ticketId: ticket.id }}
                >
                  <span>
                    <span className="consumer-case-code">{ticket.trackingCode}</span>
                    <span className="block consumer-caption">{reasons.join(' · ')}</span>
                  </span>
                  <ArrowRightIcon aria-hidden className="size-4" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="consumer-dashboard-grid staff-dashboard-grid">
        <section className="consumer-surface consumer-dashboard-panel">
          <header className="consumer-panel-header">
            <h2>{wide ? 'Atendimentos recentes' : 'Meus atendimentos'}</h2>
            <Link to="/atendimentos" className="consumer-text-link">
              Ver todos
            </Link>
          </header>
          {recent.isPending ? (
            <Skeleton className="m-5 h-24" />
          ) : recent.isError ? (
            <div className="p-4">
              <QueryError
                message="Não foi possível carregar os atendimentos recentes. Tente de novo."
                onRetry={() => void recent.refetch()}
              />
            </div>
          ) : rows.length ? (
            <ul className="consumer-dashboard-list">
              {rows.map((ticket) => (
                <li key={ticket.id}>
                  <RecentTicket
                    ticket={ticket}
                    assignee={
                      ticket.assigneeId === account.id
                        ? account.name
                        : names.get(ticket.assigneeId ?? '')
                    }
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="consumer-empty">
              {wide
                ? 'Nenhum atendimento disponível neste escopo.'
                : 'Você não tem atendimentos atribuídos.'}
            </p>
          )}
        </section>
        <RecentNotifications />
      </div>
    </>
  );
}

function RecentTicket({ ticket, assignee }: { ticket: TicketSummary; assignee?: string | null }) {
  return (
    <Link
      to="/reclamacoes/$ticketId"
      params={{ ticketId: ticket.id }}
      aria-label={`Abrir atendimento ${ticket.trackingCode}: ${ticket.problem}`}
      className="staff-recent-row"
    >
      <span className="min-w-0">
        <span className="consumer-case-code">{ticket.trackingCode}</span>
        <span className="block font-semibold wrap-anywhere">{ticket.problem}</span>
        <span className="consumer-caption">
          {ticket.categoryName} ·{' '}
          {assignee ?? (ticket.assigneeId ? 'Responsável definido' : 'Sem responsável')}
        </span>
      </span>
      <span className="flex flex-wrap gap-1.5">
        <StatusBadge status={ticket.status} />
        {ticket.priority && <PriorityBadge priority={ticket.priority} />}
        <SlaBadge status={ticket.slaStatus} />
      </span>
      <time dateTime={ticket.updatedAt} className="consumer-caption">
        {formatDateTime(ticket.updatedAt)}
      </time>
    </Link>
  );
}
