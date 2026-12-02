import { MediationStatus, type MediationResponse } from '@residencia/contracts';
import { useNavigate } from '@tanstack/react-router';
import { ClipboardListIcon, HandshakeIcon, ClockIcon, CircleCheckIcon } from 'lucide-react';
import { useState } from 'react';

import { useSession } from '@/features/auth/queries';
import { useAssignees } from '@/features/catalog/queries';
import { useTicket } from '@/features/tickets/queries';
import { hasAnyPermission } from '@/lib/permissions';
import { PageHeading } from '@/components/page-heading';
import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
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
      <PageHeading
        title="Mediações"
        className="consumer-page-title"
        description="Acompanhe mediações autorizadas e propostas em andamento."
      />

      <section className="consumer-metrics" aria-label="Resumo das mediações">
        {[
          { title: 'Total de mediações', result: total, icon: ClipboardListIcon, tone: 'slate' },
          { title: 'Em andamento', result: active, icon: HandshakeIcon, tone: 'blue' },
          { title: 'Acordos pendentes', result: pending, icon: ClockIcon, tone: 'amber' },
          { title: 'Encerradas', result: closed, icon: CircleCheckIcon, tone: 'green' },
        ].map(({ title, result, icon: Icon, tone }) => (
          <article key={title} className="consumer-surface consumer-metric">
            <span className="consumer-icon" data-tone={tone}>
              <Icon aria-hidden />
            </span>
            {result.isPending ? (
              <Skeleton className="h-7 w-10" />
            ) : (
              <strong>{result.isError ? '—' : (result.data?.pagination.total ?? '—')}</strong>
            )}
            <h2>{title}</h2>
            {result.isError && (
              <button
                type="button"
                className="consumer-text-link w-fit"
                onClick={() => void result.refetch()}
              >
                Tentar de novo
              </button>
            )}
          </article>
        ))}
      </section>

      <div className="consumer-surface staff-mediation-filter">
        <Label htmlFor="mediacoes-situacao">Situação</Label>
        <NativeSelect
          id="mediacoes-situacao"
          value={status}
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
      </div>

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
            <Empty>
              <EmptyDescription>Nenhuma mediação encontrada.</EmptyDescription>
            </Empty>
          ) : null}

          {items.length > 0 ? (
            <ul className="consumer-surface staff-admin-list">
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
          ) : null}
        </div>
      )}

      {pagination && pagination.totalPages > 1 ? (
        <nav aria-label="Paginação" className="flex items-center justify-between gap-2 text-sm">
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
    <li className="staff-admin-row">
      <div className="min-w-0 space-y-2">
        {ticket.data && (
          <>
            <p className="consumer-case-code">{ticket.data.trackingCode}</p>
            <p className="font-semibold wrap-anywhere">{ticket.data.problem}</p>
          </>
        )}
        <div className="flex flex-wrap gap-x-3 gap-y-1 consumer-caption">
          <span className="staff-record-status">{mediationStatusLabels[mediation.status]}</span>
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
          <>
            <span className="text-muted-foreground">Justificativa da recusa</span>
            <p>{mediation.refusalJustification}</p>
          </>
        ) : null}
      </div>
      <Button variant="outline" size="sm" className="w-fit" onClick={onOpen}>
        Abrir caso
      </Button>
    </li>
  );
}
