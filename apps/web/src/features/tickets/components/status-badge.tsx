import type { TicketPriority, TicketStatus } from '@residencia/contracts';

import { StatusPill, type StatusTone } from '@/components/status-pill';
import { cn } from '@/lib/utils';
import { ticketPriorityLabels, ticketStatusLabels } from '@/lib/labels';

const STATUS_TONES: Record<TicketStatus, StatusTone> = {
  SUBMITTED: 'info',
  ROUTED: 'routed',
  IN_SERVICE: 'active',
  IN_NEGOTIATION: 'mediation',
  IN_MEDIATION: 'mediation',
  RESOLVED: 'success',
  CLOSED: 'neutral',
};

const PRIORITY_TONES: Record<TicketPriority, StatusTone> = {
  LOW: 'neutral',
  MEDIUM: 'warn',
  HIGH: 'danger',
};

const badgeTextClass = 'h-auto min-h-5 min-w-max whitespace-nowrap px-2.5 py-1 leading-none';

export function StatusBadge({ status, className }: { status: TicketStatus; className?: string }) {
  return (
    <StatusPill
      tone={STATUS_TONES[status]}
      data-ticket-status={status}
      className={cn(badgeTextClass, className)}
    >
      {ticketStatusLabels[status]}
    </StatusPill>
  );
}

export function PriorityBadge({
  priority,
  className,
}: {
  priority: TicketPriority;
  className?: string;
}) {
  return (
    <StatusPill
      tone={PRIORITY_TONES[priority]}
      data-ticket-priority={priority}
      className={cn(badgeTextClass, className)}
    >
      {`Prioridade ${ticketPriorityLabels[priority]}`}
    </StatusPill>
  );
}
