import { Link, type LinkProps } from '@tanstack/react-router';
import { ArrowLeftIcon, ChevronLeftIcon } from 'lucide-react';

/** The way up from a sub-page, placed above its heading. */
export function BackLink({
  to,
  params,
  children,
  label = `Voltar para ${children}`,
  variant = 'compact',
}: Pick<LinkProps, 'to' | 'params'> & {
  children: string;
  label?: string;
  variant?: 'compact' | 'arrow';
}) {
  const Icon = variant === 'arrow' ? ArrowLeftIcon : ChevronLeftIcon;
  return (
    <Link
      to={to}
      params={params}
      aria-label={label}
      className={
        variant === 'arrow'
          ? '-ml-1 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-md px-1 text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring'
          : '-ml-1 inline-flex w-fit items-center gap-0.5 text-sm text-muted-foreground hover:text-foreground'
      }
    >
      <Icon aria-hidden className="size-4" />
      {children}
    </Link>
  );
}
