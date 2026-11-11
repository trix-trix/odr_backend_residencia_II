import { Link, type LinkProps } from '@tanstack/react-router';
import { ChevronLeftIcon } from 'lucide-react';

/** The way up from a sub-page, placed above its heading. */
export function BackLink({ to, children }: { to: LinkProps['to']; children: string }) {
  return (
    <Link
      to={to}
      aria-label={`Voltar para ${children}`}
      className="-ml-1 inline-flex w-fit items-center gap-0.5 text-sm text-muted-foreground hover:text-foreground"
    >
      <ChevronLeftIcon aria-hidden className="size-4" />
      {children}
    </Link>
  );
}
