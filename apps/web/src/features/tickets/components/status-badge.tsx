import type { ComponentProps } from 'react';
import type { TicketPriority, TicketStatus } from '@residencia/contracts';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { ticketPriorityLabels, ticketStatusLabels } from '@/lib/labels';

type BadgeVariant = ComponentProps<typeof Badge>['variant'];

const STATUS_VARIANTS: Record<TicketStatus, BadgeVariant> = {
  SUBMITTED: 'outline',
  ROUTED: 'outline',
  IN_SERVICE: 'secondary',
  IN_NEGOTIATION: 'secondary',
  IN_MEDIATION: 'secondary',
  RESOLVED: 'default',
  CLOSED: 'outline',
};

const badgeTextClass = 'h-auto min-h-5 min-w-max whitespace-nowrap px-2.5 py-1 leading-none';

export function StatusBadge({ status, className }: { status: TicketStatus; className?: string }) {
  return (
    <Badge
      data-ticket-status={status}
      variant={STATUS_VARIANTS[status]}
      className={cn(badgeTextClass, className)}
    >
      {ticketStatusLabels[status]}
    </Badge>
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
    <Badge
      data-ticket-priority={priority}
      variant={priority === 'HIGH' ? 'destructive' : 'outline'}
      className={cn(badgeTextClass, className)}
    >
      {`Prioridade ${ticketPriorityLabels[priority]}`}
    </Badge>
  );
}
