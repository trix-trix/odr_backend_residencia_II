import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { PageHeading } from '@/components/page-heading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { TicketList } from '@/features/tickets/components/ticket-list';
import { TrackingCodeLookupForm } from '@/features/tickets/components/tracking-code-lookup';
import { useMyTickets } from '@/features/tickets/queries';
import { messageForError } from '@/lib/error-messages';

const myTicketsRoute = getRouteApi('/reclamacoes');

export function MyTicketsPage() {
  const navigate = useNavigate();
  const search = myTicketsRoute.useSearch();
  const [page, setPage] = useState(1);
  const tickets = useMyTickets({ page });
  const pagination = tickets.data?.pagination;

  return (
    <div className="flex flex-col gap-8">
      <PageHeading title="Minhas reclamações" />

      <TrackingCodeLookupForm />
      {search.codigoNaoEncontrado ? (
        <Alert>
          <AlertDescription>
            Você entrou com sua chave de acesso, mas o código {search.codigoNaoEncontrado} não foi
            encontrado entre seus casos. Você pode abrir um caso na lista abaixo ou consultar outro
            código.
          </AlertDescription>
        </Alert>
      ) : null}
      {search.erroConsultaCodigo ? (
        <Alert variant="destructive">
          <AlertDescription>
            Você entrou com sua chave de acesso, mas não foi possível consultar o código{' '}
            {search.erroConsultaCodigo} agora. Tente consultá-lo novamente abaixo ou abra um caso na
            lista.
          </AlertDescription>
        </Alert>
      ) : null}

      <TicketList
        tickets={tickets.data?.data ?? []}
        loading={tickets.isPending}
        error={
          tickets.error
            ? messageForError(
                tickets.error,
                'Não foi possível carregar suas reclamações. Tente novamente em instantes.',
              )
            : null
        }
        onRetry={() => void tickets.refetch()}
        onOpen={(ticket) =>
          void navigate({ to: '/reclamacoes/$ticketId', params: { ticketId: ticket.id } })
        }
        onNew={() => void navigate({ to: '/reclamacoes/nova' })}
      />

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
