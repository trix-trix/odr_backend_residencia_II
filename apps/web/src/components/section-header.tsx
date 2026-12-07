import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface SectionHeaderProps {
  title: ReactNode;
  /** Lets the section point `aria-labelledby` at this heading. */
  titleId?: string;
  description?: ReactNode;
  action?: ReactNode;
  /** Draws a rule under the header, for panels whose body starts flush. */
  bordered?: boolean;
  headingLevel?: 'h2' | 'h3';
  className?: string;
}

/** The heading row of a section or panel, with an optional control on the right. */
export function SectionHeader({
  title,
  titleId,
  description,
  action,
  bordered = false,
  headingLevel: Heading = 'h2',
  className,
}: SectionHeaderProps) {
  return (
    <div
      data-slot="section-header"
      className={cn(
        'flex flex-wrap items-start justify-between gap-x-4 gap-y-2',
        bordered && 'border-b border-(--border-subtle) pb-3',
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <Heading
          id={titleId}
          className={cn(
            'font-heading font-semibold tracking-tight text-balance',
            Heading === 'h2' ? 'text-lg' : 'text-base',
          )}
        >
          {title}
        </Heading>
        {description ? (
          <p className="text-sm text-pretty text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
