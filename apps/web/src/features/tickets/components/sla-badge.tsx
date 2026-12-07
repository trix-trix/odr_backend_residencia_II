import type { ComponentProps } from 'react';
import type { SlaStatus } from '@residencia/contracts';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type BadgeVariant = ComponentProps<typeof Badge>['variant'];

const SLA_LABELS: Record<SlaStatus, string> = {
  ON_TRACK: 'Dentro do prazo',
  DUE_TODAY: 'Vence hoje',
  OVERDUE: 'Atrasado',
  MET: 'Respondido',
};

const SLA_VARIANTS: Record<SlaStatus, BadgeVariant> = {
  ON_TRACK: 'outline',
  DUE_TODAY: 'secondary',
  OVERDUE: 'destructive',
  MET: 'outline',
};

const badgeTextClass = 'h-auto min-h-5 min-w-max whitespace-nowrap px-2.5 py-1 leading-none';

export function SlaBadge({ status, className }: { status: SlaStatus; className?: string }) {
  return (
    <Badge
      data-sla-status={status}
      variant={SLA_VARIANTS[status]}
      className={cn(badgeTextClass, className)}
    >
      {SLA_LABELS[status]}
    </Badge>
  );
}
