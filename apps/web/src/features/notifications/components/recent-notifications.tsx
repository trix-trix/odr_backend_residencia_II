import { Link } from '@tanstack/react-router';
import { BellIcon } from 'lucide-react';

import { QueryError } from '@/components/query-error';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/lib/format';

import { notificationTypes } from '../notification-types';
import { useMarkNotificationRead, useNotifications } from '../queries';

export function RecentNotifications() {
  const notifications = useNotifications({ page: 1, pageSize: 5 });
  const markRead = useMarkNotificationRead();

  return (
    <section className="consumer-surface consumer-dashboard-panel" aria-labelledby="recent-notices">
      <header className="consumer-panel-header">
        <h2 id="recent-notices">Notificações recentes</h2>
        <Link to="/notificacoes" className="consumer-text-link">
          Ver central
        </Link>
      </header>
      {notifications.isPending ? (
        <Skeleton className="m-5 h-24" />
      ) : notifications.isError ? (
        <div className="p-5">
          <QueryError
            message="Não foi possível carregar as notificações."
            onRetry={() => void notifications.refetch()}
          />
        </div>
      ) : notifications.data.data.length ? (
        <ul className="consumer-dashboard-list">
          {notifications.data.data.map((item) => {
            const { label, icon: Icon } = notificationTypes[item.type];
            return (
              <li
                key={item.id}
                className="consumer-notice-preview"
                data-unread={item.readAt === null}
              >
                <span className="consumer-icon">
                  <Icon aria-hidden />
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="font-semibold">{label}</p>
                  <p className="consumer-caption wrap-anywhere">{item.content}</p>
                  <p className="consumer-caption">
                    <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time> ·{' '}
                    {item.readAt === null ? 'Não lida' : 'Lida'}
                  </p>
                  {item.ticketId ? (
                    <Link
                      to="/reclamacoes/$ticketId"
                      params={{ ticketId: item.ticketId }}
                      className="consumer-text-link"
                      onClick={() => {
                        if (item.readAt === null) markRead.mutate(item.id);
                      }}
                    >
                      Abrir atendimento
                    </Link>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="consumer-empty">
          <span className="consumer-icon">
            <BellIcon aria-hidden />
          </span>
          <h3>Sem notificações recentes</h3>
          <p>As atualizações dos seus atendimentos aparecerão aqui.</p>
        </div>
      )}
    </section>
  );
}
