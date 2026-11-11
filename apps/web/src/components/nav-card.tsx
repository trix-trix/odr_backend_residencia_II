import { Link, type LinkProps } from '@tanstack/react-router';
import { ChevronRightIcon, type LucideIcon } from 'lucide-react';

/** A destination shown as a card that is itself the link: icon, title, one line of purpose. */
export function NavCard({
  to,
  title,
  description,
  icon: Icon,
  label,
}: {
  to: LinkProps['to'];
  title: string;
  description: string;
  icon: LucideIcon;
  /** The accessible name, when "Abrir <title>" does not read well. */
  label?: string;
}) {
  return (
    <Link
      to={to}
      aria-label={label ?? `Abrir ${title}`}
      className="group flex items-start gap-4 rounded-xl border bg-card p-4 text-card-foreground transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
        <Icon aria-hidden className="size-4.5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="font-heading font-medium">{title}</h2>
        <span className="text-sm text-muted-foreground">{description}</span>
      </span>
      <ChevronRightIcon
        aria-hidden
        className="mt-2 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
      />
    </Link>
  );
}
