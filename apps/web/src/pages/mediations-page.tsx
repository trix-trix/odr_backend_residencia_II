import { MediationStatus, type MediationResponse } from '@residencia/contracts';
import { useNavigate } from '@tanstack/react-router';
import { ClipboardListIcon, HandshakeIcon, ClockIcon, CircleCheckIcon } from 'lucide-react';
import { useState } from 'react';

import { useSession } from '@/features/auth/queries';
import { useAssignees } from '@/features/catalog/queries';
import { useTicket } from '@/features/tickets/queries';
import { hasAnyPermission } from '@/lib/permissions';
import { MetricCard } from '@/components/metric-card';
import { PageHeader } from '@/components/page-header';
import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { StatusPill, type StatusTone } from '@/components/status-pill';
import { SurfaceCard } from '@/components/surface-card';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { useMediations, useTicketAgreements } from '@/features/mediation/queries';
import { formatCountdown, formatDateTime } from '@/lib/format';
import { messageForError } from '@/lib/error-messages';
import { mediationStatusLabels } from '@/lib/labels';

const situacoes = MediationStatus.options;

const mediationStatusTones: Record<MediationStatus, StatusTone> = {
  FORWARDED: 'info',
  IN_PROGRESS: 'active',
  AGREEMENT_PENDING: 'warn',
  REFUSED: 'danger',
  DEADLINE_EXPIRED: 'danger',
  CLOSED: 'neutral',
};

export function MediationsPage() {
  const navigate = useNavigate();
  const account = useSession().data?.account;
  const assignees = useAssignees(
    account?.kind === 'EMPLOYEE' && hasAnyPermission(account, ['TICKET_ASSIGN', 'STAFF_VIEW']),
  );
  const mediatorNames = new Map(assignees.data?.map(({ id, name }) => [id, name]));
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<MediationStatus | ''>('');
  const mediations = useMediations({
    page,
    status: status === '' ? undefined : status,
    pageSize: 8,
  });
  const total = useMediations({ page: 1, pageSize: 1 });
  const active = useMediations({ page: 1, pageSize: 1, status: 'IN_PROGRESS' });
  const pending = useMediations({ page: 1, pageSize: 1, status: 'AGREEMENT_PENDING' });
  const closed = useMediations({ page: 1, pageSize: 1, status: 'CLOSED' });
  const pagination = mediations.data?.pagination;
  const items = mediations.data?.data ?? [];

  return (
    <div className="consumer-stack staff-page">
      <PageHeader
        title="Mediações"
        description="Acompanhe mediações autorizadas e propostas em andamento."
      />

      <section className="consumer-metrics" aria-label="Resumo das mediações">
        {[
          {
            title: 'Total de mediações',
            result: total,
            icon: ClipboardListIcon,
            tone: 'neutral' as const,
          },
          { title: 'Em andamento', result: active, icon: HandshakeIcon, tone: 'active' as const },
          {
            title: 'Acordos pendentes',
            result: pending,
            icon: ClockIcon,
            tone: 'warn' as const,
          },
          { title: 'Encerradas', result: closed, icon: CircleCheckIcon, tone: 'success' as const },
        ].map(({ title, result, icon, tone }) => (
          <MetricCard
            key={title}
            label={title}
            value={result.isError ? '—' : (result.data?.pagination.total ?? '—')}
            icon={icon}
            tone={tone}
            loading={result.isPending}
            caption={
              result.isError ? (
                <button
                  type="button"
                  className="consumer-text-link w-fit"
                  onClick={() => void result.refetch()}
                >
                  Tentar de novo
                </button>
              ) : undefined
            }
          />
        ))}
      </section>

      <SurfaceCard
        as="section"
        aria-label="Filtros de mediações"
        padding="md"
        className="flex-row flex-wrap items-center gap-3 sm:px-5"
      >
        <Label htmlFor="mediacoes-situacao">Situação</Label>
        <NativeSelect
          id="mediacoes-situacao"
          value={status}
          className="w-full sm:w-56"
          onChange={(event) => {
            const value = event.target.value;
            setStatus(value === '' ? '' : MediationStatus.parse(value));
            setPage(1);
          }}
        >
          <option value="">Todas</option>
          {situacoes.map((situacao) => (
            <option key={situacao} value={situacao}>
              {mediationStatusLabels[situacao]}
            </option>
          ))}
        </NativeSelect>
      </SurfaceCard>

      {mediations.isPending ? (
        <SkeletonGroup className="flex flex-col gap-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </SkeletonGroup>
      ) : (
        <div className="flex flex-col gap-4">
          {mediations.error ? (
            <QueryError
              message={messageForError(
                mediations.error,
                'Não foi possível carregar as mediações. Use o botão Tentar de novo.',
              )}
              onRetry={() => void mediations.refetch()}
            />
          ) : null}

          {items.length === 0 && !mediations.error ? (
            <SurfaceCard padding="md">
              <Empty>
                <EmptyDescription>Nenhuma mediação encontrada.</EmptyDescription>
              </Empty>
            </SurfaceCard>
          ) : null}

          {items.length > 0 ? (
            <SurfaceCard padding="none" className="overflow-hidden">
              <ul className="divide-y divide-(--border-subtle)">
                {items.map((mediation) => (
                  <MediationItem
                    key={mediation.id}
                    mediation={mediation}
                    mediatorName={
                      mediation.mediatorId === account?.id
                        ? account?.name
                        : mediatorNames.get(mediation.mediatorId ?? '')
                    }
                    canReadTicket={Boolean(
                      account &&
                      hasAnyPermission(account, ['TICKET_VIEW_ASSIGNED', 'TICKET_VIEW_ALL']),
                    )}
                    onOpen={() =>
                      void navigate({
                        to: '/reclamacoes/$ticketId',
                        params: { ticketId: mediation.ticketId },
                      })
                    }
                  />
                ))}
              </ul>
            </SurfaceCard>
          ) : null}
        </div>
      )}

      {pagination && pagination.totalPages > 1 ? (
        <nav
          aria-label="Paginação"
          className="flex flex-wrap items-center justify-between gap-2 rounded-(--radius-surface) border border-(--border-subtle) bg-(--surface-elevated) px-4 py-3 text-sm"
        >
          <Button
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            Anterior
          </Button>
          <span>{`Página ${page} de ${pagination.totalPages}`}</span>
          <Button
            variant="outline"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            Próxima
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

function MediationItem({
  mediation,
  onOpen,
  mediatorName,
  canReadTicket,
}: {
  mediation: MediationResponse;
  onOpen: () => void;
  mediatorName?: string | null;
  canReadTicket: boolean;
}) {
  const ticket = useTicket(canReadTicket ? mediation.ticketId : '');
  const agreements = useTicketAgreements(
    canReadTicket && mediation.status === 'AGREEMENT_PENDING' ? mediation.ticketId : '',
  );
  const pending = agreements.data?.find(
    (agreement) => agreement.mediationId === mediation.id && agreement.status === 'PENDING',
  );

  return (
    <li className="flex min-w-0 flex-col gap-3 p-4 wrap-anywhere sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <div className="min-w-0 space-y-2">
        {ticket.data && (
          <>
            <p className="consumer-case-code">{ticket.data.trackingCode}</p>
            <p className="font-semibold wrap-anywhere">{ticket.data.problem}</p>
          </>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 consumer-caption">
          <StatusPill tone={mediationStatusTones[mediation.status]}>
            {mediationStatusLabels[mediation.status]}
          </StatusPill>
          {mediation.mediatorId === null ? (
            <span className="text-muted-foreground">Sem mediador</span>
          ) : (
            <span>{mediatorName ?? 'Mediador designado'}</span>
          )}
          {mediation.responseDeadlineAt !== null ? (
            <span className="text-muted-foreground">
              {`Prazo de resposta: ${formatDateTime(mediation.responseDeadlineAt)}`}
              {mediation.status === 'FORWARDED'
                ? ` (${formatCountdown(mediation.responseDeadlineAt)})`
                : null}
            </span>
          ) : null}
          {pending && <span>Prazo do acordo: {formatDateTime(pending.acceptanceDeadlineAt)}</span>}
          {mediation.startedAt !== null ? (
            <span className="text-muted-foreground">
              {`Iniciada em ${formatDateTime(mediation.startedAt)}`}
            </span>
          ) : null}
        </div>
        {mediation.status === 'REFUSED' && mediation.refusalJustification ? (
          <div className="flex flex-col gap-0.5 text-sm">
            <span className="text-muted-foreground">Justificativa da recusa</span>
            <p>{mediation.refusalJustification}</p>
          </div>
        ) : null}
      </div>
      <Button variant="outline" size="sm" className="w-fit shrink-0" onClick={onOpen}>
        Abrir caso
      </Button>
    </li>
  );
}
