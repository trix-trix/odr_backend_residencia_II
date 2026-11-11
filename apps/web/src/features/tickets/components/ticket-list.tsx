import type { TicketSummary } from '@residencia/contracts';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format';

import { PriorityBadge, StatusBadge } from './status-badge';

type TicketListProps = {
  tickets: readonly TicketSummary[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onOpen: (ticket: TicketSummary) => void;
  onNew: () => void;
};

export function TicketList({
  tickets,
  loading = false,
  error = null,
  onRetry,
  onOpen,
  onNew,
}: TicketListProps) {
  if (loading) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
          {onRetry ? (
            <Button variant="outline" size="sm" className="w-fit" onClick={onRetry}>
              Tentar de novo
            </Button>
          ) : null}
        </Alert>
      ) : null}

      {tickets.length === 0 && !error ? (
        <Empty>
          <EmptyDescription>Você ainda não registrou nenhuma reclamação.</EmptyDescription>
          <Button onClick={onNew}>Registrar uma reclamação</Button>
        </Empty>
      ) : null}

      {tickets.length > 0 ? (
        <>
          <div className="flex justify-end">
            <Button onClick={onNew}>+ Nova reclamação</Button>
          </div>
          <ul className="flex flex-col gap-3">
            {tickets.map((ticket) => (
              <li key={ticket.id}>
                <button
                  type="button"
                  onClick={() => onOpen(ticket)}
                  className="flex w-full flex-col gap-2 rounded-xl bg-card p-4 text-left text-sm text-card-foreground ring-1 ring-foreground/10 transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span className="font-medium text-base leading-snug">{ticket.problem}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={ticket.status} />
                    {ticket.priority !== null ? <PriorityBadge priority={ticket.priority} /> : null}
                  </span>
                  <span className="text-muted-foreground">{`Código ${ticket.trackingCode}`}</span>
                  <span className="text-muted-foreground">{ticket.categoryName}</span>
                  <span className="text-muted-foreground">
                    {`Registrado em ${formatDate(ticket.createdAt)}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
