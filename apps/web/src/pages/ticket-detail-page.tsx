import { getRouteApi, Link } from '@tanstack/react-router';
import type { AccountResponse, TicketEventResponse, TicketResponse } from '@residencia/contracts';
import { useState } from 'react';
import {
  CalendarDaysIcon,
  FileTextIcon,
  HistoryIcon,
  MessageSquareTextIcon,
  PaperclipIcon,
} from 'lucide-react';

import { PageHeading } from '@/components/page-heading';
import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { awaitsConsumer } from '@/features/consumer/followups';
import { TicketAiSummary } from '@/features/ai/components/ticket-ai-summary';
import { useSession } from '@/features/auth/queries';
import { BackLink } from '@/components/back-link';
import { conversationReadOnlyReason } from '@/features/conversations/can-write';
import { ConversationPanel } from '@/features/conversations/components/conversation-panel';
import { mediationEnabled } from '@/lib/features';
import { useTicketAgreements, useTicketMediations } from '@/features/mediation/queries';
import { AgreementPanel } from '@/features/mediation/components/agreement-panel';
import { MediationPanel } from '@/features/mediation/components/mediation-panel';
import { TicketAttachments } from '@/features/tickets/components/ticket-attachments';
import { ReopenTicketPanel } from '@/features/tickets/components/reopen-ticket-panel';
import { SlaBadge } from '@/features/tickets/components/sla-badge';
import { TicketDetail } from '@/features/tickets/components/ticket-detail';
import { TicketResolutionActions } from '@/features/tickets/components/ticket-resolution-actions';
import { TicketSatisfactionPanel } from '@/features/tickets/components/ticket-satisfaction-panel';
import { TicketTimeline } from '@/features/tickets/components/ticket-timeline';
import { TicketTriageActions } from '@/features/tickets/components/ticket-triage-actions';
import { PriorityBadge, StatusBadge } from '@/features/tickets/components/status-badge';
import { useTicket, useTicketEvents } from '@/features/tickets/queries';
import { ApiRequestError } from '@/lib/api/client';
import { messageForError } from '@/lib/error-messages';
import { formatDateTime } from '@/lib/format';
import { ticketEventKindLabels } from '@/lib/labels';
import { hasAnyPermission } from '@/lib/permissions';

const ticketRoute = getRouteApi('/reclamacoes/$ticketId');

export function TicketDetailPage() {
  const { ticketId } = ticketRoute.useParams();
  const ticket = useTicket(ticketId);
  const events = useTicketEvents(ticketId);
  const { data: session } = useSession();
  const account = session?.account ?? null;

  return (
    <div className="flex flex-col gap-8">
      {account?.kind === 'EMPLOYEE' ? (
        <BackLink to="/atendimentos">Atendimentos</BackLink>
      ) : (
        <BackLink to="/reclamacoes">Minhas reclamações</BackLink>
      )}

      {ticket.isPending ? <TicketSkeleton /> : null}

      {ticket.isError ? (
        <TicketError error={ticket.error} onRetry={() => void ticket.refetch()} />
      ) : null}

      {ticket.data ? (
        <>
          {account?.kind === 'EMPLOYEE' ? (
            <StaffTicketDetail
              ticket={ticket.data}
              ticketId={ticketId}
              account={account}
              events={events.data ?? []}
              eventsLoading={events.isPending}
              eventsError={
                events.error
                  ? messageForError(
                      events.error,
                      'Não foi possível carregar o andamento. Atualize a página e tente de novo.',
                    )
                  : null
              }
              onRetryEvents={() => void events.refetch()}
            />
          ) : (
            <ConsumerTicketDetail
              key={ticketId}
              ticket={ticket.data}
              account={account}
              events={events.data ?? []}
              eventsLoading={events.isPending}
              onRetryEvents={() => void events.refetch()}
              eventsError={
                events.error
                  ? messageForError(events.error, 'Não foi possível carregar o andamento.')
                  : null
              }
            />
          )}
        </>
      ) : null}
    </div>
  );
}

const consumerTabs = [
  { value: 'resumo', label: 'Resumo', icon: FileTextIcon },
  { value: 'conversa', label: 'Conversa', icon: MessageSquareTextIcon },
  { value: 'andamento', label: 'Andamento', icon: HistoryIcon },
  { value: 'anexos', label: 'Anexos', icon: PaperclipIcon },
] as const;

function ConsumerTicketDetail({
  ticket,
  account,
  events,
  eventsLoading,
  eventsError,
  onRetryEvents,
}: {
  ticket: TicketResponse;
  account: AccountResponse | null;
  events: readonly TicketEventResponse[];
  eventsLoading: boolean;
  eventsError: string | null;
  onRetryEvents: () => void;
}) {
  const [tab, setTab] = useState('resumo');
  const [chatOpened, setChatOpened] = useState(false);
  const mediationId = account && mediationEnabled() ? ticket.id : '';
  const mediations = useTicketMediations(mediationId);
  const agreements = useTicketAgreements(mediationId);
  const showMediation = Boolean(
    mediationId &&
    ((mediations.data?.length ?? 0) > 0 ||
      (agreements.data?.length ?? 0) > 0 ||
      ticket.resolutionPath === 'MEDIATION' ||
      ticket.status === 'IN_MEDIATION'),
  );
  const selectedTab = tab === 'acordos' && !showMediation ? 'resumo' : tab;

  return (
    <div className="consumer-stack">
      <header className="consumer-surface consumer-case-header">
        <div className="flex flex-wrap items-center gap-2">
          <span className="consumer-case-code">{ticket.trackingCode}</span>
          <StatusBadge status={ticket.status} />
          {ticket.priority && <PriorityBadge priority={ticket.priority} />}
        </div>
        <PageHeading
          title={ticket.problem}
          className="consumer-page-title whitespace-pre-wrap wrap-anywhere"
        />
        <p className="consumer-caption flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>{ticket.categoryName}</span>
          <span className="inline-flex items-center gap-1.5">
            <CalendarDaysIcon className="size-4" aria-hidden />
            {formatDateTime(ticket.createdAt)}
          </span>
        </p>
      </header>

      <Tabs
        value={selectedTab}
        onValueChange={(value) => {
          setTab(value);
          if (value === 'conversa') setChatOpened(true);
        }}
        className="min-w-0 gap-4"
      >
        <TabsList variant="line" className="consumer-tabs" aria-label="Seções do atendimento">
          {consumerTabs.map(({ value, label, icon: Icon }) => (
            <TabsTrigger key={value} value={value} className="consumer-tab">
              <Icon aria-hidden />
              {label}
            </TabsTrigger>
          ))}
          {showMediation ? (
            <TabsTrigger value="acordos" className="consumer-tab">
              Mediação e acordos
            </TabsTrigger>
          ) : null}
        </TabsList>
        <TabsContent value="resumo" keepMounted className="min-w-0">
          <div className="consumer-stack">
            {account ? <TicketSatisfactionPanel ticket={ticket} account={account} /> : null}
            {showMediation && agreements.data?.some(awaitsConsumer) ? (
              <div className="consumer-surface consumer-case-header">
                <p className="font-semibold">Proposta de acordo aguardando resposta</p>
                <button
                  type="button"
                  className="consumer-text-link w-fit"
                  onClick={() => setTab('acordos')}
                >
                  Ler proposta de acordo
                </button>
              </div>
            ) : null}
            <TicketDetail ticket={ticket} summaryOnly />
            {account ? (
              <>
                <ReopenTicketPanel ticket={ticket} account={account} />
                <TicketTriageActions ticket={ticket} account={account} />
                <TicketResolutionActions ticket={ticket} account={account} />
              </>
            ) : null}
          </div>
        </TabsContent>
        <TabsContent value="conversa" keepMounted className="min-w-0">
          {chatOpened ? (
            <div className="consumer-surface consumer-detail-panel consumer-chat">
              <ConversationPanel
                ticketId={ticket.id}
                readOnly={account ? conversationReadOnlyReason(ticket, account) : null}
                viewerId={account?.id}
                attendantName={ticket.assignee?.name}
              />
            </div>
          ) : null}
        </TabsContent>
        <TabsContent value="andamento" className="consumer-surface consumer-detail-panel min-w-0">
          <TicketTimeline
            viewer="CONSUMER"
            events={events}
            loading={eventsLoading}
            error={eventsError}
            onRetry={onRetryEvents}
          />
        </TabsContent>
        <TabsContent value="anexos" className="consumer-surface consumer-detail-panel min-w-0">
          <TicketAttachments ticketId={ticket.id} consumer />
        </TabsContent>
        {showMediation && account ? (
          <TabsContent value="acordos" keepMounted className="min-w-0">
            <div className="consumer-surface consumer-detail-panel consumer-stack consumer-agreements">
              <MediationPanel ticketId={ticket.id} account={account} />
              <AgreementPanel ticketId={ticket.id} account={account} />
            </div>
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}

function StaffTicketDetail({
  ticket,
  ticketId,
  account,
  events,
  eventsLoading,
  eventsError,
  onRetryEvents,
}: {
  ticket: TicketResponse;
  ticketId: string;
  account: AccountResponse;
  events: readonly TicketEventResponse[];
  eventsLoading: boolean;
  eventsError: string | null;
  onRetryEvents: () => void;
}) {
  const canTriage =
    ticket.status !== 'CLOSED' &&
    hasAnyPermission(account, ['TICKET_PRIORITIZE', 'TICKET_RESPOND', 'TICKET_ASSIGN']);
  const canResolve = hasAnyPermission(account, ['TICKET_RESPOND', 'TICKET_CLOSE']);
  const latestUpdate = [...events].sort(
    (a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt),
  )[0];
  const consumerName = events.find((event) => event.actor.kind === 'CONSUMER' && event.actor.name)
    ?.actor.name;

  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)] lg:gap-6">
      <div className="lg:col-span-2">
        <PageHeading
          title={
            <>
              Atendimento <span className="font-mono text-primary">#{ticket.trackingCode}</span>
            </>
          }
          className="text-2xl"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                status={ticket.status}
                className="border-primary/20 bg-primary/10 text-primary"
              />
              <SlaBadge status={ticket.slaStatus} />
              {ticket.priority !== null ? <PriorityBadge priority={ticket.priority} /> : null}
              {conversationReadOnlyReason(ticket, account) === null ? (
                <Link
                  to="/atendimentos/$ticketId/responder"
                  params={{ ticketId: ticket.id }}
                  className={buttonVariants({ className: 'h-9 gap-2' })}
                >
                  <MessageSquareTextIcon aria-hidden="true" />
                  Responder
                </Link>
              ) : null}
            </div>
          }
        />
      </div>

      <section className="min-w-0 rounded-xl border bg-card p-4 shadow-sm sm:p-6 lg:col-span-2">
        <TicketDetail ticket={ticket} staffView />
        <div className="mt-6 border-t pt-5">
          <TicketAttachments ticketId={ticketId} />
        </div>
      </section>

      <section className="min-w-0 rounded-xl border bg-card p-4 shadow-sm sm:p-5 lg:col-start-1 lg:row-start-3">
        <Tabs defaultValue="resposta" className="gap-5">
          <TabsList
            variant="line"
            className="h-auto w-full justify-start gap-2 overflow-x-auto rounded-none border-b px-0 pb-1"
          >
            <TabsTrigger value="resposta" className="px-3 py-2 data-active:text-primary">
              Resposta
            </TabsTrigger>
            <TabsTrigger value="historico" className="px-3 py-2 data-active:text-primary">
              Histórico
            </TabsTrigger>
            <TabsTrigger value="cliente" className="px-3 py-2 data-active:text-primary">
              Detalhes do cliente
            </TabsTrigger>
          </TabsList>

          <TabsContent value="resposta" className="min-w-0">
            {eventsLoading ? (
              <SkeletonGroup className="flex flex-col gap-3">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-16 w-full" />
              </SkeletonGroup>
            ) : eventsError ? (
              <QueryError message={eventsError} onRetry={onRetryEvents} />
            ) : latestUpdate ? (
              <article className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">Última atualização</h2>
                  <time
                    dateTime={latestUpdate.occurredAt}
                    className="text-sm text-muted-foreground"
                  >
                    {formatDateTime(latestUpdate.occurredAt)}
                  </time>
                </div>
                <p className="font-medium">{ticketEventKindLabels[latestUpdate.kind]}</p>
                <p className="text-sm text-muted-foreground">
                  {latestUpdate.actor.name ??
                    (latestUpdate.actor.kind === 'EMPLOYEE'
                      ? 'Equipe de atendimento'
                      : latestUpdate.actor.kind === 'CONSUMER'
                        ? 'Consumidor (anônimo)'
                        : 'Sistema')}
                </p>
                {latestUpdate.note ? (
                  <p className="break-words whitespace-pre-wrap">{latestUpdate.note}</p>
                ) : latestUpdate.kind === 'REPLIED' ? (
                  <a href="#responder" className="w-fit text-sm font-medium text-primary underline">
                    Ver mensagem na conversa
                  </a>
                ) : (
                  <p className="text-sm text-muted-foreground">Sem observação adicional.</p>
                )}
              </article>
            ) : (
              <Empty>
                <EmptyDescription>Ainda não há resposta registrada no histórico.</EmptyDescription>
              </Empty>
            )}
          </TabsContent>

          <TabsContent value="historico" className="min-w-0">
            <TicketTimeline
              viewer="EMPLOYEE"
              title="Histórico"
              events={events}
              loading={eventsLoading}
              error={eventsError}
            />
          </TabsContent>

          <TabsContent value="cliente" className="min-w-0">
            {eventsLoading ? (
              <SkeletonGroup className="flex flex-col gap-3">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-8 w-64" />
              </SkeletonGroup>
            ) : eventsError ? (
              <QueryError message={eventsError} onRetry={onRetryEvents} />
            ) : consumerName ? (
              <dl className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <dt className="text-sm text-muted-foreground">Nome</dt>
                  <dd className="break-words">{consumerName}</dd>
                </div>
              </dl>
            ) : (
              <Empty>
                <EmptyDescription>
                  Nenhum dado de identificação do cliente está disponível neste atendimento.
                </EmptyDescription>
              </Empty>
            )}
          </TabsContent>
        </Tabs>
      </section>

      <aside className="flex min-w-0 flex-col gap-5 lg:col-start-2 lg:row-start-3">
        <TicketAiSummary ticketId={ticketId} />
        <ReopenTicketPanel ticket={ticket} account={account} />
        <TicketSatisfactionPanel ticket={ticket} account={account} />
        {canTriage ? (
          <section className="min-w-0 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
            <TicketTriageActions ticket={ticket} account={account} />
          </section>
        ) : null}
        {canResolve ? (
          <section className="min-w-0 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
            <TicketResolutionActions ticket={ticket} account={account} />
          </section>
        ) : null}
        {mediationEnabled() ? (
          <>
            <section className="min-w-0 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
              <MediationPanel ticketId={ticketId} account={account} />
            </section>
            <section className="min-w-0 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
              <AgreementPanel ticketId={ticketId} account={account} />
            </section>
          </>
        ) : null}
      </aside>

      <section
        id="responder"
        className="min-w-0 scroll-mt-20 rounded-xl border bg-card p-4 shadow-sm sm:p-5 lg:col-span-2 lg:row-start-4"
      >
        <ConversationPanel
          ticketId={ticketId}
          readOnly={conversationReadOnlyReason(ticket, account)}
          viewer="EMPLOYEE"
          viewerId={account.id}
        />
      </section>
    </div>
  );
}

function TicketSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-4">
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-32 w-full" />
    </SkeletonGroup>
  );
}

function TicketError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  // The API answers 404 both for a missing chamado and for one that belongs to someone
  // else, so the page must not tell the two apart.
  if (error instanceof ApiRequestError && error.status === 404) {
    return <PageHeading title="Reclamação não encontrada." />;
  }

  return (
    <QueryError
      message={messageForError(
        error,
        'Não foi possível carregar a reclamação. Use o botão Tentar de novo.',
      )}
      onRetry={onRetry}
    />
  );
}
