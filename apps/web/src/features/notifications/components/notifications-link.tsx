import { Link } from '@tanstack/react-router';

import { useUnreadCount } from '@/features/notifications/queries';

/** Shows the badge only for a positive count; a pending or failed count shows the plain link. */
export function NotificationsLink({ className }: { className?: string }) {
  const { data } = useUnreadCount(true);
  const count = data?.count ?? 0;

  if (count === 0) {
    return (
      <Link to="/notificacoes" className={className}>
        Notificações
      </Link>
    );
  }

  const badge = count > 99 ? '99+' : String(count);
  const unread = count === 1 ? '1 não lida' : `${count} não lidas`;

  return (
    <Link to="/notificacoes" className={className} aria-label={`Notificações, ${unread}`}>
      Notificações
      <span className="ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
        {badge}
      </span>
    </Link>
  );
}
