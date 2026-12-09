import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { CircleCheckIcon, UserRoundIcon } from 'lucide-react';
import { useState } from 'react';

import type { TicketEventResponse } from '@residencia/contracts';

import { BackLink } from '@/components/back-link';
import { PageHeader } from '@/components/page-header';
import { QueryError } from '@/components/query-error';
import { SkeletonGroup } from '@/components/loading';
import { SurfaceCard } from '@/components/surface-card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { ReplyDraftAssistant } from '@/features/ai/components/reply-draft-assistant';
import { ChatWorkspace } from '@/features/conversations/components/conversation-panel';
import { PriorityBadge, StatusBadge } from '@/features/tickets/components/status-badge';
import { SlaBadge } from '@/features/tickets/components/sla-badge';
import { MessageComposer } from '@/features/conversations/components/message-composer';
import { conversationReadOnlyReason } from '@/features/conversations/can-write';
import { useConversations } from '@/features/conversations/queries';
import { useSession } from '@/features/auth/queries';
import { useTicket, useTicketEvents } from '@/features/tickets/queries';
import { ApiRequestError } from '@/lib/api/client';
import { formatDateTime } from '@/lib/format';
import { messageForError } from '@/lib/error-messages';

const replyRoute = getRouteApi('/atendimentos/$ticketId/responder');

function consumerName(events: readonly TicketEventResponse[] | undefined): string | null {
  const name = events?.find((event) => event.actor.kind === 'CONSUMER' && event.actor.name?.trim())
    ?.actor.name;
  return name?.trim() || null;
}

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase('pt-BR') ?? '')
    .join('');
}

export function StaffReplyPage() {
  const { ticketId } = replyRoute.useParams();
  const navigate = useNavigate();
  const ticket = useTicket(ticketId);
  const events = useTicketEvents(ticketId);
  const conversations = useConversations(ticketId);
  const { data: session } = useSession();
  const [sent, setSent] = useState(false);
  // A new object each time staff choose to use a draft, so using the same draft twice still works.
  const [insertedDraft, setInsertedDraft] = useState<{ text: string } | null>(null);
  const account = session?.account ?? null;
  const attendance = conversations.data?.find((conversation) => conversation.type === 'ATTENDANCE');
  const name = consumerName(events.data);
  const readOnlyReason =
    account?.kind === 'EMPLOYEE' && ticket.data
      ? conversationReadOnlyReason(ticket.data, account)
      : null;

  function backToTicket() {
    void navigate({ to: '/reclamacoes/$ticketId', params: { ticketId } });
  }

  if (sent) {
    return (
      <SurfaceCard
        as="section"
        padding="none"
        className="mx-auto w-full max-w-3xl items-center gap-5 px-5 py-10 text-center sm:px-8 sm:py-14"
      >
        <span className="flex size-16 items-center justify-center rounded-full border border-(--status-success-border) bg-(--status-success-bg) text-(--status-success-ink)">
          <CircleCheckIcon aria-hidden="true" className="size-9" />
        </span>
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">Resposta enviada</h1>
          <p className="font-medium">Resposta enviada com sucesso</p>
          <p className="max-w-xl text-sm text-muted-foreground">
            O consumidor foi notificado no sistema sobre a nova resposta.
          </p>
        </div>
        <Link
          to="/reclamacoes/$ticketId"
          params={{ ticketId }}
          className={buttonVariants({ className: 'mt-2' })}
        >
          Voltar ao atendimento
        </Link>
      </SurfaceCard>
    );
  }

  return (
    <div className="consumer-stack staff-page staff-workspace-page">
      <BackLink
        to="/reclamacoes/$ticketId"
        params={{ ticketId }}
        label="Voltar ao atendimento"
        variant="arrow"
      >
        Voltar ao atendimento
      </BackLink>

      {ticket.isPending ? (
        <SkeletonGroup className="flex flex-col gap-4">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-72 w-full rounded-xl" />
        </SkeletonGroup>
      ) : ticket.isError ? (
        ticket.error instanceof ApiRequestError && ticket.error.status === 404 ? (
          <PageHeader title="Atendimento não encontrado." />
        ) : (
          <QueryError
            message={messageForError(
              ticket.error,
              'Não foi possível carregar o atendimento. Use o botão Tentar de novo.',
            )}
            onRetry={() => void ticket.refetch()}
          />
        )
      ) : ticket.data ? (
        <>
          <PageHeader
            title={
              <>
                Responder atendimento{' '}
                <span className="font-mono text-(--brand-accent-ink)">
                  #{ticket.data.trackingCode}
                </span>
              </>
            }
          />

          {conversations.isPending ? (
            <SurfaceCard padding="md">
              <SkeletonGroup className="flex flex-col gap-4">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-32 w-full" />
              </SkeletonGroup>
            </SurfaceCard>
          ) : conversations.isError ? (
            <QueryError
              message={messageForError(
                conversations.error,
                'Não foi possível carregar a conversa. Tente novamente.',
              )}
              onRetry={() => void conversations.refetch()}
            />
          ) : !attendance ? (
            <SurfaceCard padding="md">
              <Empty>
                <EmptyDescription>
                  Não há uma conversa de atendimento disponível para este chamado.
                </EmptyDescription>
              </Empty>
            </SurfaceCard>
          ) : (
            <div className="staff-reply-grid">
              {account?.kind !== 'EMPLOYEE' ? (
                <p role="alert" className="text-sm text-destructive">
                  Esta tela está disponível somente para funcionários.
                </p>
              ) : (
                <ChatWorkspace
                  key={attendance.id}
                  conversation={attendance}
                  viewerId={account.id}
                  title="Conversa de atendimento"
                  expandable
                  actions={
                    !attendance.closedAt && !readOnlyReason ? (
                      <ReplyDraftAssistant
                        ticketId={ticketId}
                        compact
                        onInsert={(text) => setInsertedDraft({ text })}
                      />
                    ) : null
                  }
                  composer={
                    attendance.closedAt !== null ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm text-muted-foreground">
                          Esta conversa foi encerrada.
                        </p>
                        <Button type="button" variant="outline" onClick={backToTicket}>
                          Cancelar
                        </Button>
                      </div>
                    ) : readOnlyReason ? (
                      <p role="alert" className="text-sm text-destructive">
                        {readOnlyReason}
                      </p>
                    ) : (
                      <MessageComposer
                        conversationId={attendance.id}
                        accountId={account.id}
                        fieldLabel="Escreva sua resposta"
                        submitLabel="Enviar resposta"
                        onCancel={backToTicket}
                        onSent={() => setSent(true)}
                        insertedDraft={insertedDraft}
                      />
                    )
                  }
                />
              )}
              <aside
                className="consumer-surface consumer-detail-panel consumer-stack staff-reply-context"
                aria-label="Contexto do atendimento"
                tabIndex={0}
              >
                <div className="flex flex-wrap items-center gap-4 border-b border-(--border-subtle) pb-4">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-full border border-(--border-subtle) bg-(--consumer-tint) font-semibold text-(--brand-accent-ink)">
                    {name ? (
                      initials(name)
                    ) : (
                      <UserRoundIcon aria-hidden="true" className="size-5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-semibold">
                      {name ?? 'Identificação do consumidor indisponível'}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {events.isPending
                        ? 'Carregando identificação do consumidor…'
                        : events.isError
                          ? 'Não foi possível consultar os dados de identificação.'
                          : name
                            ? 'Consumidor'
                            : 'O atendimento não possui nome do consumidor disponível.'}
                    </p>
                  </div>
                  {events.isError ? (
                    <QueryError
                      message={messageForError(
                        events.error,
                        'Não foi possível carregar a identificação do consumidor.',
                      )}
                      onRetry={() => void events.refetch()}
                    />
                  ) : null}
                </div>

                <div className="flex flex-col gap-1">
                  <p className="text-sm text-muted-foreground">Assunto do atendimento</p>
                  <h2 className="text-lg font-semibold leading-snug wrap-anywhere">
                    {ticket.data.problem}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Atendimento registrado em {formatDateTime(ticket.data.createdAt)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <StatusBadge status={ticket.data.status} />
                  <SlaBadge status={ticket.data.slaStatus} />
                  {ticket.data.priority && <PriorityBadge priority={ticket.data.priority} />}
                </div>
                <p className="consumer-caption">
                  {ticket.data.categoryName} · {ticket.data.sectorName ?? 'Sem setor'}
                </p>
              </aside>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
