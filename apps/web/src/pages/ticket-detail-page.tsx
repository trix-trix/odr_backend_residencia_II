import { getRouteApi, Link } from '@tanstack/react-router';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { buttonVariants, Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ConversationPanel } from '@/features/conversations/components/conversation-panel';
import { TicketAttachments } from '@/features/tickets/components/ticket-attachments';
import { TicketDetail } from '@/features/tickets/components/ticket-detail';
import { TicketTimeline } from '@/features/tickets/components/ticket-timeline';
import { useTicket, useTicketEvents } from '@/features/tickets/queries';
import { ApiRequestError } from '@/lib/api/client';
import { messageForError } from '@/lib/error-messages';

const ticketRoute = getRouteApi('/reclamacoes/$ticketId');

export function TicketDetailPage() {
  const { ticketId } = ticketRoute.useParams();
  const ticket = useTicket(ticketId);
  const events = useTicketEvents(ticketId);

  return (
    <div className="flex flex-col gap-8">
      <Link to="/reclamacoes" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
        ← Minhas reclamações
      </Link>

      {ticket.isPending ? <TicketSkeleton /> : null}

      {ticket.isError ? (
        <TicketError error={ticket.error} onRetry={() => void ticket.refetch()} />
      ) : null}

      {ticket.data ? (
        <>
          <TicketDetail ticket={ticket.data} />
          <ConversationPanel ticketId={ticketId} />
          <TicketAttachments ticketId={ticketId} />
          <TicketTimeline
            events={events.data ?? []}
            loading={events.isPending}
            error={events.error ? messageForError(events.error) : null}
          />
        </>
      ) : null}
    </div>
  );
}

function TicketSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}

function TicketError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  // The API answers 404 both for a missing chamado and for one that belongs to someone
  // else, so the page must not tell the two apart.
  if (error instanceof ApiRequestError && error.status === 404) {
    return <h1 className="text-xl font-semibold">Reclamação não encontrada.</h1>;
  }

  return (
    <Alert variant="destructive" className="flex flex-col gap-3">
      <AlertDescription>{messageForError(error)}</AlertDescription>
      <Button variant="outline" size="sm" className="self-start" onClick={onRetry}>
        Tentar de novo
      </Button>
    </Alert>
  );
}
