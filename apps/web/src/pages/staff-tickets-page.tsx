import { useNavigate } from '@tanstack/react-router';
import { SearchIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { PageHeading } from '@/components/page-heading';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { useSession } from '@/features/auth/queries';
import { StaffTicketList } from '@/features/tickets/components/staff-ticket-list';
import { TrackingCodeLookupForm } from '@/features/tickets/components/tracking-code-lookup';
import { useMyTickets } from '@/features/tickets/queries';
import { messageForError } from '@/lib/error-messages';
import { hasPermission } from '@/lib/permissions';
import { ticketStatusLabels, ticketTypeLabels } from '@/lib/labels';
import { TicketStatus, TicketType } from '@residencia/contracts';
import type { AccountResponse, TicketSummary } from '@residencia/contracts';

type Scope = 'mine' | 'all';

export function StaffTicketsPage() {
  const navigate = useNavigate();
  const { data: session } = useSession();
  const account = session?.account ?? null;

  const onOpen = (ticket: TicketSummary) =>
    void navigate({ to: '/reclamacoes/$ticketId', params: { ticketId: ticket.id } });

  return (
    <div className="flex flex-col gap-8">
      <PageHeading
        title="Meus atendimentos"
        description="Acompanhe os chamados disponíveis para o seu perfil."
      />
      <TrackingCodeLookupForm />

      {/* The route guard loads the session first; the list waits here for an account so no query goes out without one. */}
      {account ? (
        <StaffQueue account={account} onOpen={onOpen} />
      ) : (
        <StaffTicketList tickets={[]} loading emptyMessage="" onOpen={onOpen} />
      )}
    </div>
  );
}

function StaffQueue({
  account,
  onOpen,
}: {
  account: AccountResponse;
  onOpen: (ticket: TicketSummary) => void;
}) {
  const canSeeAll = hasPermission(account, 'TICKET_VIEW_ALL');
  const [scope, setScope] = useState<Scope>('mine');
  const [status, setStatus] = useState<TicketStatus>();
  const [type, setType] = useState<TicketType>();
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState<string>();
  const [page, setPage] = useState(1);

  // Without TICKET_VIEW_ALL the queue is always the account's own, whatever the scope state holds.
  const effectiveScope: Scope = canSeeAll ? scope : 'mine';
  const filtered = status !== undefined || type !== undefined || search !== undefined;

  const tickets = useMyTickets({
    page,
    status,
    type,
    q: search,
    assigneeId: effectiveScope === 'mine' ? account.id : undefined,
  });
  const pagination = tickets.data?.pagination;

  function changeScope(next: Scope) {
    setScope(next);
    setPage(1);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = searchText.trim();
    setSearch(text === '' ? undefined : text);
    setPage(1);
  }

  function clearFilters() {
    setStatus(undefined);
    setType(undefined);
    setSearchText('');
    setSearch(undefined);
    setPage(1);
  }

  return (
    <div className="flex flex-col gap-5">
      {canSeeAll ? (
        <div role="group" aria-label="Escopo" className="flex flex-wrap gap-2">
          <Button
            variant={effectiveScope === 'mine' ? 'default' : 'outline'}
            aria-pressed={effectiveScope === 'mine'}
            onClick={() => changeScope('mine')}
          >
            Meus atendimentos
          </Button>
          <Button
            variant={effectiveScope === 'all' ? 'default' : 'outline'}
            aria-pressed={effectiveScope === 'all'}
            onClick={() => changeScope('all')}
          >
            Todos
          </Button>
        </div>
      ) : null}

      <section
        aria-label="Filtros de atendimentos"
        className="rounded-xl border bg-card p-4 shadow-sm sm:p-5"
      >
        <form
          role="search"
          onSubmit={submitSearch}
          className="grid grid-cols-1 items-end gap-4 md:grid-cols-[minmax(16rem,1fr)_12rem_12rem_auto]"
        >
          <div className="flex min-w-0 flex-col gap-2">
            <Label htmlFor="staff-search">Buscar por assunto</Label>
            <div className="relative">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="staff-search"
                type="text"
                maxLength={100}
                placeholder="Digite o assunto"
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                className="h-10 pl-9"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="staff-status">Situação</Label>
            <NativeSelect
              id="staff-status"
              value={status ?? ''}
              onChange={(event) => {
                setStatus(valueOrUndefined<TicketStatus>(event.target.value));
                setPage(1);
              }}
              className="w-full"
            >
              <option value="">Todas</option>
              {TicketStatus.options.map((value) => (
                <option key={value} value={value}>
                  {ticketStatusLabels[value]}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="staff-type">Tipo</Label>
            <NativeSelect
              id="staff-type"
              value={type ?? ''}
              onChange={(event) => {
                setType(valueOrUndefined<TicketType>(event.target.value));
                setPage(1);
              }}
              className="w-full"
            >
              <option value="">Todos</option>
              {TicketType.options.map((value) => (
                <option key={value} value={value}>
                  {ticketTypeLabels[value]}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="flex flex-wrap gap-2 sm:justify-end">
            <Button type="submit" className="h-10">
              Buscar
            </Button>
            <Button type="button" variant="outline" onClick={clearFilters} className="h-10">
              Limpar filtros
            </Button>
          </div>
        </form>
      </section>

      <StaffTicketList
        tickets={tickets.data?.data ?? []}
        loading={tickets.isPending}
        error={
          tickets.error
            ? messageForError(
                tickets.error,
                'Não foi possível carregar os chamados. Use o botão Tentar de novo.',
              )
            : null
        }
        onRetry={() => void tickets.refetch()}
        onOpen={onOpen}
        emptyMessage={
          effectiveScope === 'mine' && !filtered
            ? 'Você não tem atendimentos.'
            : 'Nenhum chamado encontrado.'
        }
      />

      {pagination && pagination.totalPages > 1 ? (
        <nav
          aria-label="Paginação"
          className="flex items-center justify-between gap-2 rounded-xl border bg-card px-4 py-3 text-sm shadow-sm"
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

/** The empty option of a filter select means "no filter". */
function valueOrUndefined<T extends string>(value: string): T | undefined {
  return value === '' ? undefined : (value as T);
}
