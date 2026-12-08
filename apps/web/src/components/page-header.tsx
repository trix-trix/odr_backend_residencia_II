import type { LinkProps } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { BackLink } from '@/components/back-link';
import { PageHeading } from '@/components/page-heading';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  backLink?: Pick<LinkProps, 'to' | 'params'> & { label: string };
  title: ReactNode;
  description?: ReactNode;
  /** A short kicker above the title, such as the area of the app. */
  eyebrow?: string;
  actions?: ReactNode;
  className?: string;
}

/** The top of a page: way back, eyebrow and the page's single `h1` (through `PageHeading`). */
export function PageHeader({
  backLink,
  title,
  description,
  eyebrow,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header className={cn('flex flex-col gap-2', className)}>
      {backLink ? (
        <BackLink to={backLink.to} params={backLink.params}>
          {backLink.label}
        </BackLink>
      ) : null}
      {eyebrow ? (
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {eyebrow}
        </p>
      ) : null}
      <PageHeading title={title} description={description} actions={actions} />
    </header>
  );
}
