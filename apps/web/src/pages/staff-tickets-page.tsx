import { useNavigate } from '@tanstack/react-router';
import { FilterIcon, SearchIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { PageHeader } from '@/components/page-header';
import { SurfaceCard } from '@/components/surface-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { useAssignees, useCategories, useSectors } from '@/features/catalog/queries';
import { canUseWideQueue, staffQueueScopeLabel } from '@/features/staff/scope';
import { dateInputToRange } from '@/features/reports/format';
import { useSession } from '@/features/auth/queries';
import { StaffTicketList } from '@/features/tickets/components/staff-ticket-list';
import { TrackingCodeLookupForm } from '@/features/tickets/components/tracking-code-lookup';
import { useMyTickets } from '@/features/tickets/queries';
import { messageForError } from '@/lib/error-messages';
import { hasPermission } from '@/lib/permissions';
import { ticketStatusLabels, ticketTypeLabels } from '@/lib/labels';
import { TicketStatus, TicketType } from '@residencia/contracts';
import type { AccountResponse, TicketListQuery, TicketSummary } from '@residencia/contracts';

type Scope = 'mine' | 'all';

export function StaffTicketsPage() {
  const navigate = useNavigate();
  const { data: session } = useSession();
  const account = session?.account ?? null;

  const onOpen = (ticket: TicketSummary) =>
    void navigate({ to: '/reclamacoes/$ticketId', params: { ticketId: ticket.id } });

  return (
    <div className="consumer-stack staff-page">
      <PageHeader
        title="Atendimentos"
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
  const canSeeAll = canUseWideQueue(account);
  const canListAssignees =
    hasPermission(account, 'TICKET_ASSIGN') || hasPermission(account, 'STAFF_VIEW');
  const assignees = useAssignees(canListAssignees);
  const sectors = useSectors();
  const categories = useCategories();
  const [scope, setScope] = useState<Scope>(canSeeAll ? 'all' : 'mine');
  const [status, setStatus] = useState<TicketStatus>();
  const [type, setType] = useState<TicketType>();
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState<string>();
  const [page, setPage] = useState(1);
  const [categoryId, setCategory] = useState('');
  const [sectorId, setSector] = useState('');
  const [assigneeId, setAssignee] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [sort, setSort] = useState<TicketListQuery['sort']>('-updatedAt');
  const invalidRange = Boolean(start && end && start > end);
  const names = new Map(assignees.data?.map(({ id, name }) => [id, name]));
  const sectorNames = new Map(sectors.data?.map(({ id, name }) => [id, name]));

  // Without TICKET_VIEW_ALL the queue is always the account's own, whatever the scope state holds.
  const effectiveScope: Scope = canSeeAll ? scope : 'mine';
  const filtered = Boolean(
    status ||
    type ||
    search ||
    categoryId ||
    sectorId ||
    (effectiveScope === 'all' && assigneeId) ||
    start ||
    end,
  );

  const tickets = useMyTickets(
    {
      page,
      status,
      type,
      q: search,
      assigneeId: effectiveScope === 'mine' ? account.id : assigneeId || undefined,
      categoryId: categoryId || undefined,
      sectorId: sectorId || undefined,
      sort,
      ...dateInputToRange(start, end),
    },
    !invalidRange,
  );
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
    setCategory('');
    setSector('');
    setAssignee('');
    setStart('');
    setEnd('');
    setSort('-updatedAt');
    setPage(1);
  }

  return (
    <div className="consumer-stack">
      {canSeeAll ? (
        <div role="group" aria-label="Escopo" className="consumer-filters">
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

      <SurfaceCard
        as="section"
        aria-label="Filtros de atendimentos"
        className="rounded-xl bg-card sm:p-5"
      >
        <form role="search" onSubmit={submitSearch} className="staff-filters">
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
          <details className="staff-filter-details">
            <summary>
              <FilterIcon aria-hidden className="size-4" /> Mais filtros
            </summary>
            <div className="staff-filter-options">
              <label>
                Categoria
                <NativeSelect
                  value={categoryId}
                  onChange={(event) => {
                    setCategory(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Todas</option>
                  {categories.data?.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              <label>
                Setor
                <NativeSelect
                  value={sectorId}
                  onChange={(event) => {
                    setSector(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Todos</option>
                  {sectors.data?.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </NativeSelect>
              </label>
              {effectiveScope === 'all' && canListAssignees && (
                <label>
                  Responsável
                  <NativeSelect
                    value={assigneeId}
                    onChange={(event) => {
                      setAssignee(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Todos</option>
                    {assignees.data?.map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
              )}
              <label>
                Data inicial
                <Input
                  type="date"
                  value={start}
                  onChange={(event) => {
                    setStart(event.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <label>
                Data final
                <Input
                  type="date"
                  value={end}
                  onChange={(event) => {
                    setEnd(event.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <label>
                Ordenar por
                <NativeSelect
                  value={sort}
                  onChange={(event) => {
                    setSort(event.target.value as TicketListQuery['sort']);
                    setPage(1);
                  }}
                >
                  <option value="-updatedAt">Atualizados recentemente</option>
                  <option value="-createdAt">Registrados recentemente</option>
                  <option value="createdAt">Registrados primeiro</option>
                  <option value="updatedAt">Atualizados primeiro</option>
                </NativeSelect>
              </label>
            </div>
            {invalidRange && (
              <p role="alert" className="text-sm text-destructive">
                A data inicial deve vir antes ou ser igual à data final.
              </p>
            )}
            {(categories.isError || sectors.isError || assignees.isError) && (
              <p role="status" className="consumer-caption">
                Algumas opções de filtro estão indisponíveis.
              </p>
            )}
          </details>
        </form>
      </SurfaceCard>

      <div className="flex flex-wrap items-center justify-between gap-2 consumer-caption">
        <span>
          {effectiveScope === 'mine'
            ? 'Atendimentos atribuídos a você'
            : staffQueueScopeLabel(account)}
        </span>
        {pagination && !invalidRange && !tickets.isError && (
          <span role="status">
            {pagination.total} {pagination.total === 1 ? 'resultado' : 'resultados'}
          </span>
        )}
      </div>
      {!invalidRange && (
        <StaffTicketList
          names={names}
          sectorNames={sectorNames}
          account={account}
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
      )}

      {!invalidRange && pagination && pagination.totalPages > 1 ? (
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

/** The empty option of a filter select means "no filter". */
function valueOrUndefined<T extends string>(value: string): T | undefined {
  return value === '' ? undefined : (value as T);
}
