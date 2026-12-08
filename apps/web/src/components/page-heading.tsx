import type { ComponentProps, ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface PageHeadingProps extends Omit<ComponentProps<'h1'>, 'title' | 'children'> {
  title: ReactNode;
  description?: ReactNode;
  /** Controls beside the title, such as a "Novo" button. */
  actions?: ReactNode;
}

/** The one page title: every screen's `h1`, with an optional line of context under it. */
export function PageHeading({
  title,
  description,
  actions,
  className,
  ...props
}: PageHeadingProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h1
          className={cn(
            'font-heading text-2xl font-semibold tracking-tight text-balance break-words',
            className,
          )}
          {...props}
        >
          {title}
        </h1>
        {description ? (
          <p className="text-sm text-pretty text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions}
    </div>
  );
}
