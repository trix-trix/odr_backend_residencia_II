import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { FilePlus2Icon } from 'lucide-react';
import { useState } from 'react';

import { PageHeader } from '@/components/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { UpgradeAccountForm } from '@/features/auth/components/upgrade-account-form';
import { useSession } from '@/features/auth/queries';
import { TicketList } from '@/features/tickets/components/ticket-list';
import { TrackingCodeLookupForm } from '@/features/tickets/components/tracking-code-lookup';
import { ticketGroups, useConsumerTickets } from '@/features/consumer/ticket-groups';
import { messageForError } from '@/lib/error-messages';

const myTicketsRoute = getRouteApi('/reclamacoes');

export function MyTicketsPage() {
  const navigate = useNavigate();
  const search = myTicketsRoute.useSearch();
  const { data: session } = useSession();
  const anonymous = session?.account?.anonymous ?? false;
  const [upgraded, setUpgraded] = useState(false);
  const [paginationState, setPaginationState] = useState({ group: search.situacao, page: 1 });
  const page = paginationState.group === search.situacao ? paginationState.page : 1;
  const group = anonymous ? 'all' : (search.situacao ?? 'all');
  const tickets = useConsumerTickets(group, page);
  const canCreate = !anonymous || tickets.data?.pagination.total === 0;
  const pagination = tickets.data?.pagination;

  return (
    <div className="consumer-stack">
      <PageHeader
        title={anonymous ? 'Minha reclamação' : 'Minhas reclamações'}
        description="Consulte, acompanhe e responda aos seus atendimentos."
        actions={
          canCreate ? (
            <Link
              to="/reclamacoes/nova"
              className={buttonVariants({ className: 'consumer-action' })}
            >
              <FilePlus2Icon aria-hidden /> Nova reclamação
            </Link>
          ) : null
        }
      />

      {!anonymous ? <TrackingCodeLookupForm /> : null}
      {search.codigoNaoEncontrado ? (
        <Alert>
          <AlertDescription>
            Você entrou com seu código de acesso, mas o código {search.codigoNaoEncontrado} não foi
            encontrado entre seus casos. Você pode abrir um caso na lista abaixo ou consultar outro
            código.
          </AlertDescription>
        </Alert>
      ) : null}
      {search.erroConsultaCodigo ? (
        <Alert variant="destructive">
          <AlertDescription>
            Você entrou com seu código de acesso, mas não foi possível consultar o código{' '}
            {search.erroConsultaCodigo} agora. Tente consultá-lo novamente abaixo ou abra um caso na
            lista.
          </AlertDescription>
        </Alert>
      ) : null}

      {!anonymous && (
        <nav aria-label="Filtrar reclamações por situação" className="consumer-filters">
          {ticketGroups.map(({ value, label }) => (
            <Link
              key={value}
              to="/reclamacoes"
              activeOptions={{ exact: true }}
              search={(previous) => ({
                ...previous,
                situacao: value === 'all' ? undefined : value,
              })}
              aria-current={group === value ? 'true' : undefined}
              data-selected={group === value}
              className="consumer-filter"
              onClick={() =>
                setPaginationState({ group: value === 'all' ? undefined : value, page: 1 })
              }
            >
              {label}
            </Link>
          ))}
        </nav>
      )}

      <TicketList
        tickets={tickets.data?.data ?? []}
        loading={tickets.isPending}
        canCreate={canCreate && group === 'all'}
        showNew={false}
        filtered={group !== 'all'}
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

      {upgraded ? (
        <Alert>
          <AlertDescription>
            Conta identificada com sucesso. Nos próximos acessos, entre usando seu e-mail e senha —
            o código de acesso anônimo anterior foi revogado.
          </AlertDescription>
        </Alert>
      ) : null}

      {anonymous && !upgraded ? <UpgradeAccountForm onUpgraded={() => setUpgraded(true)} /> : null}

      {pagination && pagination.totalPages > 1 ? (
        <nav
          aria-label="Paginação"
          className="flex flex-wrap items-center justify-between gap-2 rounded-(--radius-surface) border border-(--border-subtle) bg-(--surface-elevated) px-4 py-3 text-sm"
        >
          <Button
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPaginationState({ group: search.situacao, page: page - 1 })}
          >
            Anterior
          </Button>
          <span>{`Página ${page} de ${pagination.totalPages}`}</span>
          <Button
            variant="outline"
            disabled={page >= pagination.totalPages}
            onClick={() => setPaginationState({ group: search.situacao, page: page + 1 })}
          >
            Próxima
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
