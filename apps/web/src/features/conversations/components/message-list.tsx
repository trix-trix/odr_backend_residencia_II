import type { AttachmentResponse, MessageResponse } from '@residencia/contracts';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { attachmentContentPath } from '@/features/attachments/api';
import { formatDateTime, formatFileSize } from '@/lib/format';

type MessageListProps = {
  messages: readonly MessageResponse[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
};

function authorLabel({ author }: MessageResponse): string {
  if (author.kind === 'SYSTEM') {
    return 'Sistema';
  }
  if (author.name) {
    return author.name;
  }
  return author.kind === 'CONSUMER' ? 'Você' : 'Equipe de atendimento';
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
  loading = false,
  error = null,
  onRetry,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: MessageListProps) {
  if (loading) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{error}</span>
            {onRetry ? (
              <Button variant="outline" size="sm" onClick={onRetry}>
                Tentar de novo
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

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
        <ol aria-label="Mensagens" className="flex flex-col gap-4">
          {messages.map((message) => (
            <li key={message.id} className="flex flex-col gap-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">{authorLabel(message)}</span>
                <time dateTime={message.sentAt} className="text-xs text-muted-foreground">
                  {formatDateTime(message.sentAt)}
                </time>
              </div>
              <p className="break-words whitespace-pre-wrap">{message.content}</p>
              {message.attachments.length > 0 ? (
                <ul className="flex flex-col gap-2 border-t pt-2">
                  {message.attachments.map((attachment) => (
                    <AttachmentItem key={attachment.id} attachment={attachment} />
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
