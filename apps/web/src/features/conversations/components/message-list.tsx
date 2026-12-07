import { useEffect, useLayoutEffect, useRef } from 'react';
import { DownloadIcon, FileImageIcon, FileTextIcon } from 'lucide-react';

import type { AttachmentResponse, MessageResponse } from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { attachmentContentPath } from '@/features/attachments/api';
import { formatDate, formatDateTime, formatFileSize } from '@/lib/format';

const timeFormat = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });

type MessageListProps = {
  messages: readonly MessageResponse[];
  viewerId?: string | null;
  active?: boolean;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
};

function authorLabel({ author }: MessageResponse, own: boolean): string {
  if (author.kind === 'SYSTEM') return 'Sistema';
  if (author.name) return author.name;
  if (own) return 'Você';
  return author.kind === 'CONSUMER' ? 'Consumidor (anônimo)' : 'Equipe de atendimento';
}

function AttachmentItem({ attachment }: { attachment: AttachmentResponse }) {
  const { id, filename, sizeBytes, status, contentType } = attachment;
  const Icon = contentType.startsWith('image/') ? FileImageIcon : FileTextIcon;

  return (
    <li className="chat-attachment">
      <Icon className="size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="wrap-anywhere font-medium">{filename}</p>
        <p className="text-xs">
          {formatFileSize(sizeBytes)}
          {status !== 'READY' && (
            <span>
              {' '}
              · <span>Envio não concluído</span>
            </span>
          )}
        </p>
      </div>
      {status === 'READY' && (
        <a
          href={attachmentContentPath(id)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Baixar ${filename}`}
          className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-sm underline underline-offset-2 focus-visible:outline-2"
        >
          <DownloadIcon className="size-3.5" aria-hidden />
          Baixar
        </a>
      )}
    </li>
  );
}

export function MessageList({
  messages,
  viewerId = null,
  active = true,
  loading = false,
  error = null,
  onRetry,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: MessageListProps) {
  const hasMessages = messages.length > 0;
  const listRef = useRef<HTMLOListElement>(null);
  const nearBottom = useRef(true);
  const previous = useRef<{ first: string; last: string; height: number; offset: number } | null>(
    null,
  );

  useLayoutEffect(() => {
    const list = listRef.current;
    const first = messages[0];
    const last = messages.at(-1);
    if (!active || !list || !first || !last) return;

    const firstRow = list.firstElementChild as HTMLLIElement | null;
    const before = previous.current;
    const height = list.scrollHeight;
    if (!before) {
      list.scrollTop = height - list.clientHeight;
    } else if (first.id !== before.first) {
      const index = messages.findIndex((message) => message.id === before.first);
      const anchor = index >= 0 ? (list.children.item(index) as HTMLLIElement | null) : null;
      if (anchor && firstRow) {
        // Anchor the bubble, since its old date separator may have moved with the new page.
        list.scrollTop +=
          (anchor.lastElementChild as HTMLElement).offsetTop - before.offset ||
          (last.id === before.last ? height - before.height : 0);
        if (list.clientHeight > 0) {
          nearBottom.current = height - list.clientHeight - list.scrollTop <= 48;
        }
      }
    } else if (nearBottom.current && (last.id !== before.last || height !== before.height)) {
      list.scrollTop = height - list.clientHeight;
    }

    previous.current = {
      first: first.id,
      last: last.id,
      height,
      offset: (firstRow?.lastElementChild as HTMLElement | undefined)?.offsetTop ?? 0,
    };
  }, [active, messages]);

  useEffect(() => {
    const list = listRef.current;
    if (!active || !list || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (list.clientHeight > 0 && nearBottom.current) {
        list.scrollTop = list.scrollHeight - list.clientHeight;
      }
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [active, loading, hasMessages]);

  return (
    <div className="chat-history">
      {error && <QueryError message={error} onRetry={onRetry} />}
      {hasMore && (
        <Button
          variant="outline"
          size="sm"
          className="mx-auto my-2 shrink-0"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore ? 'Carregando…' : 'Ver mensagens anteriores'}
        </Button>
      )}
      {loading ? (
        <SkeletonGroup className="flex flex-col gap-3 p-3">
          <Skeleton className="h-12 w-3/4" />
          <Skeleton className="ml-auto h-12 w-2/3" />
          <Skeleton className="h-12 w-3/4" />
        </SkeletonGroup>
      ) : messages.length === 0 ? (
        !error && (
          <Empty>
            <EmptyDescription>Ainda não há mensagens nesta conversa.</EmptyDescription>
          </Empty>
        )
      ) : (
        <ol
          ref={listRef}
          aria-label="Mensagens"
          tabIndex={0}
          onScroll={(event) => {
            const list = event.currentTarget;
            if (list.clientHeight > 0) {
              nearBottom.current = list.scrollHeight - list.clientHeight - list.scrollTop <= 48;
            }
          }}
          className="chat-messages min-h-0 flex-1 overflow-y-auto"
        >
          {messages.map((message, index) => {
            const prior = messages[index - 1];
            const date = formatDate(message.sentAt);
            const newDate = !prior || date !== formatDate(prior.sentAt);
            const system = message.author.kind === 'SYSTEM';
            const own = !system && viewerId !== null && message.author.id === viewerId;
            const grouped =
              !newDate &&
              !system &&
              message.author.id !== null &&
              prior?.author.id === message.author.id &&
              prior.author.kind === message.author.kind &&
              Date.parse(message.sentAt) - Date.parse(prior.sentAt) <= 5 * 60_000;

            return (
              <li
                key={message.id}
                data-direction={system ? 'system' : own ? 'sent' : 'received'}
                data-grouped={grouped}
                className="chat-message"
              >
                {newDate && (
                  <div className="chat-date" aria-label={`Mensagens de ${date}`}>
                    {date}
                  </div>
                )}
                <article className="chat-bubble">
                  <span className={grouped ? 'sr-only' : 'text-xs font-semibold'}>
                    {authorLabel(message, own)}
                  </span>
                  <p className="wrap-anywhere whitespace-pre-wrap">{message.content}</p>
                  {message.attachments.length > 0 && (
                    <ul aria-label="Anexos da mensagem" className="grid gap-1.5">
                      {message.attachments.map((attachment) => (
                        <AttachmentItem key={attachment.id} attachment={attachment} />
                      ))}
                    </ul>
                  )}
                  <time
                    dateTime={message.sentAt}
                    aria-label={formatDateTime(message.sentAt)}
                    className="justify-self-end text-xs tabular-nums"
                  >
                    {timeFormat.format(new Date(message.sentAt))}
                  </time>
                </article>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
