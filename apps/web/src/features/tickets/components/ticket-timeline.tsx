import type { TicketEventResponse } from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/lib/format';
import { ticketEventKindLabels } from '@/lib/labels';

type TicketEvent = TicketEventResponse;

type TicketTimelineProps = {
  events: readonly TicketEvent[];
  loading?: boolean;
  error?: string | null;
};

function actorLabel({ actor }: TicketEvent): string {
  if (actor.kind === 'SYSTEM') {
    return 'Sistema';
  }
  if (actor.name) {
    return actor.name;
  }
  // A consumer without a name is the person reading the chamado, so it is "you".
  return actor.kind === 'CONSUMER' ? 'Você' : 'Equipe de atendimento';
}

export function TicketTimeline({ events, loading = false, error = null }: TicketTimelineProps) {
  // The API order is not guaranteed; the andamento always reads oldest first.
  const ordered = [...events].sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Andamento</h2>

      {loading ? (
        <SkeletonGroup className="flex flex-col gap-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </SkeletonGroup>
      ) : (
        <>
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {ordered.length === 0 && !error ? (
            <Empty>
              <EmptyDescription>Ainda não há movimentações neste caso.</EmptyDescription>
            </Empty>
          ) : null}

          {ordered.length > 0 ? (
            <ol className="flex flex-col gap-4 border-l pl-4">
              {ordered.map((event) => (
                <li key={event.id} className="flex flex-col gap-1">
                  <span className="font-medium">{ticketEventKindLabels[event.kind]}</span>
                  <span className="text-muted-foreground">{actorLabel(event)}</span>
                  {event.note ? (
                    <p className="break-words whitespace-pre-wrap">{event.note}</p>
                  ) : null}
                  <time dateTime={event.occurredAt} className="text-xs text-muted-foreground">
                    {formatDateTime(event.occurredAt)}
                  </time>
                </li>
              ))}
            </ol>
          ) : null}
        </>
      )}
    </section>
  );
}
