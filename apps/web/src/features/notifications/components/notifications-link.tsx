import { Link } from '@tanstack/react-router';
import { BellIcon } from 'lucide-react';

import { buttonVariants } from '@/components/ui/button';
import { useUnreadCount } from '@/features/notifications/queries';
import { cn } from '@/lib/utils';

/**
 * `icon` is the header's bell, with the count over its corner; `text` is the labelled row of the
 * mobile menu. Shows the badge only for a positive count; a pending or failed count shows none.
 */
export function NotificationsLink({
  className,
  variant = 'text',
  onClick,
}: {
  className?: string;
  variant?: 'icon' | 'text';
  onClick?: () => void;
}) {
  const { data } = useUnreadCount(true);
  const count = data?.count ?? 0;
  const badge = count > 99 ? '99+' : String(count);
  const unread = count === 1 ? '1 não lida' : `${count} não lidas`;
  const label = count > 0 ? `Notificações, ${unread}` : 'Notificações';

  if (variant === 'icon') {
    return (
      <Link
        to="/notificacoes"
        onClick={onClick}
        aria-label={label}
        title="Notificações"
        className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'relative', className)}
      >
        <BellIcon aria-hidden />
        {count > 0 ? (
          <span
            aria-hidden
            className="absolute -top-0.5 -right-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[0.625rem] leading-none font-semibold text-white dark:text-(--background) ring-2 ring-background"
          >
            {badge}
          </span>
        ) : null}
      </Link>
    );
  }

  return (
    <Link
      to="/notificacoes"
      onClick={onClick}
      className={cn('items-center gap-2', className)}
      aria-label={count > 0 ? label : undefined}
    >
      <BellIcon aria-hidden className="size-4" />
      Notificações
      {count > 0 ? (
        <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
          {badge}
        </span>
      ) : null}
    </Link>
  );
}
