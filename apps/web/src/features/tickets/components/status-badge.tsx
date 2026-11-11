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

export function StatusBadge({ status, className }: { status: TicketStatus; className?: string }) {
  return (
    <Badge variant={STATUS_VARIANTS[status]} className={cn('whitespace-normal', className)}>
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
      variant={priority === 'HIGH' ? 'destructive' : 'outline'}
      className={cn('whitespace-normal', className)}
    >
      {`Prioridade ${ticketPriorityLabels[priority]}`}
    </Badge>
  );
}
