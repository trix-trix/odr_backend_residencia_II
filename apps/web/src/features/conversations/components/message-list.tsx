import { useLayoutEffect, useRef } from 'react';

import type { AttachmentResponse, MessageResponse } from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { attachmentContentPath } from '@/features/attachments/api';
import { formatDateTime, formatFileSize } from '@/lib/format';

type MessageListProps = {
  messages: readonly MessageResponse[];
  viewer?: 'CONSUMER' | 'EMPLOYEE';
  viewerId?: string | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
};

function authorLabel({ author }: MessageResponse, viewer: 'CONSUMER' | 'EMPLOYEE'): string {
  if (author.kind === 'SYSTEM') {
    return 'Sistema';
  }
  if (author.name) {
    return author.name;
  }
  if (author.kind === viewer) return 'Você';
  return author.kind === 'CONSUMER' ? 'Consumidor (anônimo)' : 'Equipe de atendimento';
}

function AttachmentItem({ attachment }: { attachment: AttachmentResponse }) {
  const { id, filename, sizeBytes, status } = attachment;

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="break-all">{filename}</span>
      <span className="text-muted-foreground">{formatFileSize(sizeBytes)}</span>
      {status === 'READY' ? (
        // The API authorises the request and redirects to storage, so the link targets the API route.
        <a
          href={attachmentContentPath(id)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Baixar ${filename}`}
          className="font-medium text-primary underline underline-offset-4"
        >
          Baixar
        </a>
      ) : (
        <span className="text-muted-foreground">Envio não concluído</span>
      )}
    </li>
  );
}

export function MessageList({
  messages,
  viewer = 'CONSUMER',
  viewerId = null,
  loading = false,
  error = null,
  onRetry,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: MessageListProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const nearBottomRef = useRef(true);
  const previousMessagesRef = useRef<{
    firstId: string | undefined;
    lastId: string | undefined;
    scrollHeight: number;
  } | null>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || messages.length === 0) return;

    const firstId = messages[0]?.id;
    const lastId = messages[messages.length - 1]?.id;
    const previous = previousMessagesRef.current;

    if (!previous) {
      list.scrollTop = list.scrollHeight - list.clientHeight;
    } else if (firstId !== previous.firstId && lastId === previous.lastId) {
      // Keep the same message in view when older messages are prepended.
      list.scrollTop += list.scrollHeight - previous.scrollHeight;
    } else if (lastId !== previous.lastId && nearBottomRef.current) {
      list.scrollTop = list.scrollHeight - list.clientHeight;
    }

    previousMessagesRef.current = { firstId, lastId, scrollHeight: list.scrollHeight };
  }, [messages]);

  if (loading) {
    return (
      <SkeletonGroup className="flex min-h-0 flex-1 flex-col gap-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </SkeletonGroup>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {error ? <QueryError message={error} onRetry={onRetry} /> : null}

      {hasMore ? (
        <Button variant="outline" size="sm" disabled={loadingMore} onClick={onLoadMore}>
          {loadingMore ? 'Carregando…' : 'Ver mensagens anteriores'}
        </Button>
      ) : null}

      {messages.length === 0 && !error ? (
        <Empty>
          <EmptyDescription>Ainda não há mensagens nesta conversa.</EmptyDescription>
        </Empty>
      ) : null}

      {messages.length > 0 ? (
        // Rendered in the order received: the API pages oldest first, and sorting here would reorder pages.
        <ol
          ref={listRef}
          aria-label="Mensagens"
          onScroll={(event) => {
            const list = event.currentTarget;
            nearBottomRef.current =
              list.scrollHeight - list.clientHeight - list.scrollTop <= 48;
          }}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-2"
        >
          {messages.map((message) => {
            const system = message.author.kind === 'SYSTEM';
            const sameActorKind = !system && message.author.kind === viewer;
            const sentByViewer =
              sameActorKind &&
              (message.author.id === null || viewerId === null
                ? sameActorKind
                : message.author.id === viewerId);

            return (
              <li
                key={message.id}
                data-direction={system ? 'system' : sentByViewer ? 'sent' : 'received'}
                className={`flex ${system ? 'justify-center' : sentByViewer ? 'justify-end' : 'justify-start'}`}
              >
                <article
                  className={`flex w-fit max-w-full flex-col gap-2 rounded-2xl border px-4 py-3 text-sm sm:max-w-[42rem] ${
                    system
                      ? 'border-border bg-muted/30 text-center'
                      : sentByViewer
                        ? 'rounded-br-md border-primary bg-primary text-primary-foreground'
                        : 'rounded-bl-md border-border bg-muted/50 text-card-foreground'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                    <span className="font-medium">{authorLabel(message, viewer)}</span>
                    <time dateTime={message.sentAt} className="text-xs text-current/70">
                      {formatDateTime(message.sentAt)}
                    </time>
                  </div>
                  <p className="break-words whitespace-pre-wrap">{message.content}</p>
                  {message.attachments.length > 0 ? (
                    <ul className="flex flex-col gap-2 border-t border-current/20 pt-2">
                      {message.attachments.map((attachment) => (
                        <AttachmentItem key={attachment.id} attachment={attachment} />
                      ))}
                    </ul>
                  ) : null}
                </article>
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}
