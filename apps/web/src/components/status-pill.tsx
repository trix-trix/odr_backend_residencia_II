import type { LucideIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export type StatusTone =
  'info' | 'routed' | 'active' | 'mediation' | 'warn' | 'success' | 'danger' | 'neutral';

// Literal class strings so Tailwind's scanner sees every token.
const statusToneClasses: Record<StatusTone, string> = {
  info: 'bg-[var(--status-info-bg)] border-[var(--status-info-border)] text-[var(--status-info-ink)]',
  routed:
    'bg-[var(--status-routed-bg)] border-[var(--status-routed-border)] text-[var(--status-routed-ink)]',
  active:
    'bg-[var(--status-active-bg)] border-[var(--status-active-border)] text-[var(--status-active-ink)]',
  mediation:
    'bg-[var(--status-mediation-bg)] border-[var(--status-mediation-border)] text-[var(--status-mediation-ink)]',
  warn: 'bg-[var(--status-warn-bg)] border-[var(--status-warn-border)] text-[var(--status-warn-ink)]',
  success:
    'bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success-ink)]',
  danger:
    'bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger-ink)]',
  neutral:
    'bg-[var(--status-neutral-bg)] border-[var(--status-neutral-border)] text-[var(--status-neutral-ink)]',
};

type StatusPillProps = Omit<ComponentProps<'span'>, 'children'> & {
  tone: StatusTone;
  children: ReactNode;
  icon?: LucideIcon;
  compact?: boolean;
};

/** A status shown as a pill in one of the design system's eight semantic tones. */
export function StatusPill({
  tone,
  icon: Icon,
  compact = false,
  className,
  children,
  ...props
}: StatusPillProps) {
  return (
    <Badge
      variant="outline"
      data-tone={tone}
      className={cn(
        'transition-[color,background-color,border-color] duration-150 ease-out',
        statusToneClasses[tone],
        compact && 'h-4 px-1.5 text-[0.6875rem]',
        className,
      )}
      {...props}
    >
      {Icon ? <Icon aria-hidden data-icon="inline-start" /> : null}
      {children}
    </Badge>
  );
}
