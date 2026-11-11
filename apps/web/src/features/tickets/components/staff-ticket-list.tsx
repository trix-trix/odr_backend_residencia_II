import type { TicketSummary } from '@residencia/contracts';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/lib/format';
import { ticketTypeLabels } from '@/lib/labels';

import { PriorityBadge, StatusBadge } from './status-badge';

type StaffTicketListProps = {
  tickets: readonly TicketSummary[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onOpen: (ticket: TicketSummary) => void;
  emptyMessage: string;
};

export function StaffTicketList({
  tickets,
  loading = false,
  error = null,
  onRetry,
  onOpen,
  emptyMessage,
}: StaffTicketListProps) {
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
          <EmptyDescription>{emptyMessage}</EmptyDescription>
        </Empty>
      ) : null}

      {tickets.length > 0 ? (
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
                  <span className="text-muted-foreground">{ticketTypeLabels[ticket.type]}</span>
                </span>
                <span className="text-muted-foreground">{`Código ${ticket.trackingCode}`}</span>
                <span className="text-muted-foreground">{ticket.categoryName}</span>
                {ticket.assigneeId === null ? (
                  <span className="text-muted-foreground">Sem responsável</span>
                ) : null}
                <span className="text-muted-foreground">
                  {`Atualizado em ${formatDateTime(ticket.updatedAt)}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
