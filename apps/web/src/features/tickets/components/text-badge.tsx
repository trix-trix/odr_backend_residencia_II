import type { ComponentProps } from 'react';
import { EyeOff, Sparkles, type LucideIcon } from 'lucide-react';
import type { ReportBadge as ReportBadgeValue } from '@residencia/contracts';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type BadgeVariant = ComponentProps<typeof Badge>['variant'];

const BADGES: Record<ReportBadgeValue, { label: string; Icon: LucideIcon; variant: BadgeVariant }> =
  {
    AI_EDITED: {
      label: 'Texto editado por inteligência artificial',
      Icon: Sparkles,
      variant: 'secondary',
    },
    UNFILTERED: {
      label: 'Não filtrado',
      Icon: EyeOff,
      variant: 'destructive',
    },
  };

export function TextBadge({ badge, className }: { badge: ReportBadgeValue; className?: string }) {
  const { label, Icon, variant } = BADGES[badge];

  return (
    <Badge title={label} variant={variant} className={cn('whitespace-normal', className)}>
      <Icon aria-hidden="true" />
      {label}
    </Badge>
  );
}
