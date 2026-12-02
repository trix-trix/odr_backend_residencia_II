import type { TicketSummary } from '@residencia/contracts';

import { ArrowRightIcon, ClipboardListIcon } from 'lucide-react';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { ticketTypeLabels } from '@/lib/labels';
import { formatDate } from '@/lib/format';

import { PriorityBadge, StatusBadge } from './status-badge';

type TicketListProps = {
  tickets: readonly TicketSummary[];
  loading?: boolean;
  error?: string | null;
  canCreate?: boolean;
  showNew?: boolean;
  filtered?: boolean;
  onRetry?: () => void;
  onOpen: (ticket: TicketSummary) => void;
  onNew: () => void;
};

export function TicketList({
  tickets,
  loading = false,
  error = null,
  canCreate = true,
  showNew = true,
  filtered = false,
  onRetry,
  onOpen,
  onNew,
}: TicketListProps) {
  if (loading) {
    return (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </SkeletonGroup>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? <QueryError message={error} onRetry={onRetry} /> : null}

      {tickets.length === 0 && !error ? (
        <Empty className="consumer-surface py-10">
          <span className="consumer-icon">
            <ClipboardListIcon aria-hidden />
          </span>
          <EmptyDescription>
            {filtered
              ? 'Nenhuma reclamação nesta situação.'
              : 'Você ainda não registrou nenhuma reclamação.'}
          </EmptyDescription>
          {canCreate ? <Button onClick={onNew}>Registrar uma reclamação</Button> : null}
        </Empty>
      ) : null}

      {tickets.length > 0 ? (
        <>
          {canCreate && showNew ? (
            <div className="flex justify-end">
              <Button onClick={onNew}>+ Nova reclamação</Button>
            </div>
          ) : null}
          <ul className="flex flex-col gap-3">
            {tickets.map((ticket) => (
              <li key={ticket.id}>
                <button
                  type="button"
                  onClick={() => onOpen(ticket)}
                  className="consumer-surface consumer-ticket-card"
                >
                  <span className="min-w-0 space-y-2">
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="consumer-case-code">{`Código ${ticket.trackingCode}`}</span>
                      <span className="consumer-caption">{ticketTypeLabels[ticket.type]}</span>
                    </span>
                    <span className="block line-clamp-2 text-base font-semibold wrap-anywhere">
                      {ticket.problem}
                    </span>
                    <span className="flex flex-wrap gap-x-3 gap-y-1 consumer-caption">
                      <span>{ticket.categoryName}</span>
                      <span>{`Registrado em ${formatDate(ticket.createdAt)}`}</span>
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={ticket.status} />
                    {ticket.priority !== null ? <PriorityBadge priority={ticket.priority} /> : null}
                  </span>
                  <span className="consumer-ticket-cta">
                    Acompanhar atendimento <ArrowRightIcon aria-hidden className="size-4" />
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
