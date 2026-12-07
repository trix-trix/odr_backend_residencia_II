import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import type { StatusTone } from '@/components/status-pill';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

type MetricCardProps = Omit<useRender.ComponentProps<'div'>, 'children'> & {
  label: ReactNode;
  value: ReactNode;
  caption?: ReactNode;
  icon?: LucideIcon;
  /** Colours the icon chip with a status tone; neutral when omitted. */
  tone?: StatusTone;
  /** Shows placeholders in place of the value and caption. */
  loading?: boolean;
};

/**
 * One KPI: label, figure, optional caption. Pass `render={<Link to="…" />}` (or `<a>`, `<button>`)
 * to make the whole card the control; the card adds hover and focus styles only then.
 */
export function MetricCard({
  label,
  value,
  caption,
  icon: Icon,
  tone = 'neutral',
  loading = false,
  render,
  className,
  ...props
}: MetricCardProps) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="text-sm text-muted-foreground">{label}</span>
        {Icon ? (
          <span
            data-tone={tone}
            className="flex size-8 shrink-0 items-center justify-center rounded-lg border"
            style={{
              backgroundColor: `var(--status-${tone}-bg)`,
              borderColor: `var(--status-${tone}-border)`,
              color: `var(--status-${tone}-ink)`,
            }}
          >
            <Icon aria-hidden className="size-4" />
          </span>
        ) : null}
      </div>
      {loading ? (
        <div data-slot="metric-card-loading" aria-busy="true" className="flex flex-col gap-2">
          <span className="sr-only">Carregando…</span>
          <Skeleton className="h-8 w-20" />
          {caption ? <Skeleton className="h-4 w-32" /> : null}
        </div>
      ) : (
        <>
          <span className="font-heading text-3xl font-semibold tracking-tight tabular-nums">
            {value}
          </span>
          {caption ? <span className="text-xs text-muted-foreground">{caption}</span> : null}
        </>
      )}
    </>
  );

  return useRender({
    defaultTagName: 'div',
    render,
    props: mergeProps<'div'>(
      props,
      {
        className: cn(
          'flex flex-col gap-2 rounded-(--radius-surface) border border-(--border-subtle) bg-(--surface-elevated) p-4 text-card-foreground',
          render &&
            'transition-[border-color,background-color] duration-150 ease-out hover:border-(--border-strong) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          className,
        ),
        children: content,
      },
    ),
    state: { slot: 'metric-card', loading },
  });
}
