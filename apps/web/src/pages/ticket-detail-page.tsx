import { getRouteApi } from '@tanstack/react-router';

import { PageHeading } from '@/components/page-heading';
import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/features/auth/queries';
import { BackLink } from '@/components/back-link';
import { conversationReadOnlyReason } from '@/features/conversations/can-write';
import { ConversationPanel } from '@/features/conversations/components/conversation-panel';
import { mediationEnabled } from '@/lib/features';
import { AgreementPanel } from '@/features/mediation/components/agreement-panel';
import { MediationPanel } from '@/features/mediation/components/mediation-panel';
import { TicketAttachments } from '@/features/tickets/components/ticket-attachments';
import { TicketDetail } from '@/features/tickets/components/ticket-detail';
import { TicketResolutionActions } from '@/features/tickets/components/ticket-resolution-actions';
import { TicketTimeline } from '@/features/tickets/components/ticket-timeline';
import { TicketTriageActions } from '@/features/tickets/components/ticket-triage-actions';
import { useTicket, useTicketEvents } from '@/features/tickets/queries';
import { ApiRequestError } from '@/lib/api/client';
import { messageForError } from '@/lib/error-messages';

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
          <TicketDetail ticket={ticket.data} />
          {/* Each block decides by the account's permissions and renders nothing without them. */}
          {account ? (
            <>
              <TicketTriageActions ticket={ticket.data} account={account} />
              <TicketResolutionActions ticket={ticket.data} account={account} />
              {mediationEnabled() && (
                <>
                  <MediationPanel ticketId={ticketId} account={account} />
                  <AgreementPanel ticketId={ticketId} account={account} />
                </>
              )}
            </>
          ) : null}
          <ConversationPanel
            ticketId={ticketId}
            readOnly={account ? conversationReadOnlyReason(ticket.data, account) : null}
          />
          <TicketAttachments ticketId={ticketId} />
          <TicketTimeline
            viewer={account?.kind === 'EMPLOYEE' ? 'EMPLOYEE' : 'CONSUMER'}
            events={events.data ?? []}
            loading={events.isPending}
            error={
              events.error
                ? messageForError(
                    events.error,
                    'Não foi possível carregar o andamento. Atualize a página e tente de novo.',
                  )
                : null
            }
          />
        </>
      ) : null}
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
