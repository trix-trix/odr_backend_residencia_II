import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import type { NotificationResponse } from '@residencia/contracts';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
} from '@/features/notifications/queries';
import { messageForError } from '@/lib/error-messages';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export function NotificationsPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const notifications = useNotifications({ page, unread: onlyUnread ? true : undefined });
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const items = notifications.data?.data ?? [];
  const pagination = notifications.data?.pagination;
  const hasUnread = items.some((item) => item.readAt === null);

  function open(item: NotificationResponse) {
    // Navigate without waiting for the mark-as-read request: the ticket opens either way.
    if (item.readAt === null) markRead.mutate(item.id);
    if (item.ticketId !== null) {
      void navigate({ to: '/reclamacoes/$ticketId', params: { ticketId: item.ticketId } });
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <h1 className="font-heading text-2xl font-medium">Notificações</h1>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="outline"
          aria-pressed={onlyUnread}
          className="aria-pressed:bg-muted"
          onClick={() => {
            setOnlyUnread((current) => !current);
            setPage(1);
          }}
        >
          Somente não lidas
        </Button>
        <Button
          variant="outline"
          disabled={markAllRead.isPending || !hasUnread}
          onClick={() => markAllRead.mutate()}
        >
          Marcar todas como lidas
        </Button>
      </div>

      {notifications.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : notifications.error ? (
        <Alert variant="destructive">
          <AlertDescription>{messageForError(notifications.error)}</AlertDescription>
          <Button
            variant="outline"
            size="sm"
            className="mt-2 justify-self-start"
            onClick={() => void notifications.refetch()}
          >
            Tentar de novo
          </Button>
        </Alert>
      ) : items.length === 0 ? (
        <Empty>
          <EmptyDescription>
            {onlyUnread ? 'Você não tem notificações não lidas.' : 'Você não tem notificações.'}
          </EmptyDescription>
        </Empty>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => {
            const unread = item.readAt === null;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => open(item)}
                  className={cn(
                    'flex w-full flex-col items-start gap-1 rounded-lg border bg-card p-4 text-left text-sm transition-colors hover:bg-muted',
                    unread && 'border-primary/40',
                  )}
                >
                  <span className={cn(unread && 'font-semibold')}>{item.content}</span>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
                    {unread ? (
                      <span className="rounded-full bg-primary px-2 py-0.5 text-primary-foreground">
                        Nova
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {pagination && pagination.totalPages > 1 ? (
        <nav aria-label="Paginação" className="flex items-center justify-between gap-2 text-sm">
          <Button
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            Anterior
          </Button>
          <span>{`Página ${page} de ${pagination.totalPages}`}</span>
          <Button
            variant="outline"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            Próxima
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
