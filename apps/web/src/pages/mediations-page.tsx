import { MediationStatus, type MediationResponse } from '@residencia/contracts';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { PageHeading } from '@/components/page-heading';
import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { useMediations } from '@/features/mediation/queries';
import { formatCountdown, formatDateTime } from '@/lib/format';
import { messageForError } from '@/lib/error-messages';
import { mediationStatusLabels } from '@/lib/labels';

const situacoes = MediationStatus.options;

export function MediationsPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<MediationStatus | ''>('');
  const mediations = useMediations({ page, status: status === '' ? undefined : status });
  const pagination = mediations.data?.pagination;
  const items = mediations.data?.data ?? [];

  return (
    <div className="flex flex-col gap-8">
      <PageHeading title="Mediações" />

      <div className="flex flex-col gap-2">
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
            <ul className="flex flex-col gap-3">
              {items.map((mediation) => (
                <MediationItem
                  key={mediation.id}
                  mediation={mediation}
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
}: {
  mediation: MediationResponse;
  onOpen: () => void;
}) {
  return (
    <li className="flex flex-col gap-2 rounded-xl bg-card p-4 text-sm text-card-foreground ring-1 ring-foreground/10">
      <span className="text-base font-medium">{mediationStatusLabels[mediation.status]}</span>
      {mediation.mediatorId === null ? (
        <span className="text-muted-foreground">Sem mediador</span>
      ) : null}
      {mediation.responseDeadlineAt !== null ? (
        <span className="text-muted-foreground">
          {`Prazo de resposta: ${formatDateTime(mediation.responseDeadlineAt)}`}
          {mediation.status === 'FORWARDED'
            ? ` (${formatCountdown(mediation.responseDeadlineAt)})`
            : null}
        </span>
      ) : null}
      {mediation.startedAt !== null ? (
        <span className="text-muted-foreground">
          {`Iniciada em ${formatDateTime(mediation.startedAt)}`}
        </span>
      ) : null}
      {mediation.status === 'REFUSED' && mediation.refusalJustification ? (
        <>
          <span className="text-muted-foreground">Justificativa da recusa</span>
          <p>{mediation.refusalJustification}</p>
        </>
      ) : null}
      <Button variant="outline" size="sm" className="w-fit" onClick={onOpen}>
        Abrir caso
      </Button>
    </li>
  );
}
