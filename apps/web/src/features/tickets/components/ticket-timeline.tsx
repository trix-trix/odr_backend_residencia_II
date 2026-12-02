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
  /** Who reads the andamento: an unnamed consumer is "you" only to the consumer. */
  viewer?: 'CONSUMER' | 'EMPLOYEE';
  title?: string;
};

function actorLabel({ actor }: TicketEvent, viewer: 'CONSUMER' | 'EMPLOYEE'): string {
  if (actor.kind === 'SYSTEM') {
    return 'Sistema';
  }
  if (actor.name) {
    return actor.name;
  }
  if (actor.kind === 'CONSUMER') {
    // Only the consumer who filed it reads a chamado from that side, so to them it is "you".
    return viewer === 'CONSUMER' ? 'Você' : 'Consumidor (anônimo)';
  }
  return 'Equipe de atendimento';
}

export function TicketTimeline({
  events,
  loading = false,
  error = null,
  viewer = 'CONSUMER',
  title = 'Andamento',
}: TicketTimelineProps) {
  // The API order is not guaranteed; the andamento always reads oldest first.
  const ordered = [...events].sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{title}</h2>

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
                  <span className="text-muted-foreground">{actorLabel(event, viewer)}</span>
                  {event.note ? (
                    <p className="break-words whitespace-pre-wrap">
                      {viewer === 'EMPLOYEE' && !event.notePublic ? (
                        <span className="mr-2 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                          Interno
                        </span>
                      ) : null}
                      {event.note}
                    </p>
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
