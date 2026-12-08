import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { ArrowUpRightIcon, BellIcon, CheckCheckIcon } from 'lucide-react';

import type { NotificationResponse } from '@residencia/contracts';

import { useSession } from '@/features/auth/queries';
import { notificationTypes } from '@/features/notifications/notification-types';
import { PageHeader } from '@/components/page-header';
import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { StatusPill } from '@/components/status-pill';
import { SurfaceCard } from '@/components/surface-card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadCount,
} from '@/features/notifications/queries';
import { messageForError } from '@/lib/error-messages';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export function NotificationsPage() {
  const navigate = useNavigate();
  const employee = useSession().data?.account?.kind === 'EMPLOYEE';
  const [page, setPage] = useState(1);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const notifications = useNotifications({ page, unread: onlyUnread ? true : undefined });
  const unreadCount = useUnreadCount(true);
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const items = notifications.data?.data ?? [];
  const pagination = notifications.data?.pagination;
  const unread = unreadCount.data?.count ?? 0;

  function open(item: NotificationResponse) {
    // Navigate without waiting for the mark-as-read request: the ticket opens either way.
    if (item.readAt === null) markRead.mutate(item.id);
    if (item.ticketId !== null) {
      void navigate({ to: '/reclamacoes/$ticketId', params: { ticketId: item.ticketId } });
    }
  }

  return (
    <div className="consumer-stack consumer-inbox">
      <PageHeader
        title="Notificações"
        description={
          employee
            ? 'Acompanhe atualizações, mensagens e alertas da sua operação.'
            : 'Acompanhe avisos relacionados aos seus atendimentos.'
        }
      />

      <SurfaceCard as="section" className="sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="consumer-icon rounded-full">
            <BellIcon aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-medium">Central de notificações</h2>
            {unreadCount.isPending ? (
              <Skeleton className="mt-1 h-4 w-24" />
            ) : unreadCount.isError ? (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>Contagem indisponível</span>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto px-0"
                  onClick={() => void unreadCount.refetch()}
                >
                  Atualizar contagem
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {unread} {unread === 1 ? 'não lida' : 'não lidas'}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
          <div role="group" aria-label="Filtrar notificações" className="consumer-filters">
            <Button
              variant="ghost"
              className="consumer-filter"
              aria-pressed={!onlyUnread}
              onClick={() => {
                setOnlyUnread(false);
                setPage(1);
              }}
            >
              Todas
            </Button>
            <Button
              variant="ghost"
              className="consumer-filter"
              aria-pressed={onlyUnread}
              onClick={() => {
                setOnlyUnread(true);
                setPage(1);
              }}
            >
              Não lidas
            </Button>
          </div>
          <Button
            variant="outline"
            disabled={
              markAllRead.isPending ||
              unreadCount.isPending ||
              (unreadCount.isSuccess && unread === 0)
            }
            onClick={() => markAllRead.mutate()}
          >
            <CheckCheckIcon aria-hidden="true" />
            {markAllRead.isPending ? 'Marcando…' : 'Marcar todas como lidas'}
          </Button>
        </div>
      </SurfaceCard>

      {markRead.isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(markRead.error, 'Não foi possível marcar a notificação como lida.')}
          </AlertDescription>
        </Alert>
      ) : null}
      {markAllRead.isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(
              markAllRead.error,
              'Não foi possível marcar todas as notificações como lidas.',
            )}
          </AlertDescription>
        </Alert>
      ) : null}
      {markAllRead.isSuccess ? (
        <p role="status" className="text-sm text-muted-foreground">
          Todas as notificações foram marcadas como lidas.
        </p>
      ) : null}

      <section aria-label="Lista de notificações" className="flex flex-col gap-3">
        {notifications.isPending ? (
          <SkeletonGroup className="flex flex-col gap-3">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </SkeletonGroup>
        ) : notifications.error ? (
          <QueryError
            message={messageForError(
              notifications.error,
              'Não foi possível carregar suas notificações. Tente novamente em instantes.',
            )}
            onRetry={() => void notifications.refetch()}
          />
        ) : items.length === 0 ? (
          <SurfaceCard padding="md">
            <Empty>
              <EmptyHeader>
                <span className="consumer-icon">
                  <BellIcon aria-hidden />
                </span>
                <EmptyTitle>
                  {onlyUnread
                    ? 'Você não tem notificações não lidas.'
                    : 'Você não tem notificações.'}
                </EmptyTitle>
                <EmptyDescription>
                  {onlyUnread
                    ? 'Selecione Todas para consultar as notificações já lidas.'
                    : 'As atualizações dos seus atendimentos aparecerão aqui.'}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </SurfaceCard>
        ) : (
          <SurfaceCard padding="none" className="overflow-hidden">
            <ul className="consumer-notification-list">
              {items.map((item) => {
                const isUnread = item.readAt === null;
                const { icon: Icon, label } = notificationTypes[item.type];
                return (
                  <li key={item.id}>
                    <article data-unread={isUnread} className="consumer-notification-row">
                      <div className="flex min-w-0 gap-3">
                        <span
                          className="consumer-icon"
                          data-tone={
                            item.type === 'AGREEMENT_PENDING'
                              ? 'amber'
                              : item.type === 'NEW_MESSAGE'
                                ? 'blue'
                                : 'slate'
                          }
                        >
                          <Icon aria-hidden />
                        </span>
                        <div className="flex min-w-0 flex-col gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-semibold">{label}</h2>
                            <StatusPill tone={isUnread ? 'active' : 'neutral'} compact>
                              {isUnread ? 'Não lida' : 'Lida'}
                            </StatusPill>
                          </div>
                          <p
                            className={cn(
                              'break-words text-sm leading-relaxed',
                              isUnread && 'font-medium',
                            )}
                          >
                            {item.content}
                          </p>
                          <time dateTime={item.createdAt} className="text-xs text-muted-foreground">
                            {formatDateTime(item.createdAt)}
                          </time>
                        </div>
                      </div>

                      <div className="flex w-full flex-col gap-2 sm:w-auto sm:shrink-0 sm:flex-row sm:items-center sm:justify-end">
                        {item.ticketId !== null ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="w-full sm:w-auto"
                            onClick={() => open(item)}
                          >
                            Abrir atendimento
                            <ArrowUpRightIcon aria-hidden="true" />
                          </Button>
                        ) : null}
                        {isUnread ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="w-full sm:w-auto"
                            disabled={markRead.isPending}
                            onClick={() => markRead.mutate(item.id)}
                          >
                            Marcar como lida
                          </Button>
                        ) : null}
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
          </SurfaceCard>
        )}
      </section>

      {pagination && pagination.totalPages > 1 ? (
        <nav
          aria-label="Paginação"
          className="flex flex-wrap items-center justify-between gap-2 rounded-(--radius-surface) border border-(--border-subtle) bg-(--surface-elevated) px-4 py-3 text-sm"
        >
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
