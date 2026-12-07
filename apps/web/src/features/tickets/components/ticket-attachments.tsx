import { DownloadIcon, FileIcon } from 'lucide-react';
import type { AttachmentResponse } from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Skeleton } from '@/components/ui/skeleton';
import { attachmentContentPath } from '@/features/attachments/api';
import { useTicketAttachments } from '@/features/attachments/queries';
import { formatDateTime, formatFileSize } from '@/lib/format';
import { messageForError } from '@/lib/error-messages';

type TicketAttachmentsProps = {
  ticketId: string;
  consumer?: boolean;
  enhanced?: boolean;
};

function AttachmentItem({
  attachment,
  consumer,
}: {
  attachment: AttachmentResponse;
  consumer: boolean;
}) {
  const { id, filename, sizeBytes, uploadedAt, status } = attachment;

  return (
    <li
      className={
        consumer
          ? 'flex flex-wrap items-center gap-3 py-3'
          : 'flex flex-wrap items-center justify-between gap-2 py-3'
      }
    >
      {consumer && (
        <span className="consumer-icon">
          <FileIcon aria-hidden />
        </span>
      )}
      <div
        className={consumer ? 'flex min-w-0 flex-1 flex-col gap-1' : 'flex min-w-0 flex-col gap-1'}
      >
        <span className="break-all">{filename}</span>
        <span className="text-sm text-muted-foreground">
          {consumer && `${attachment.contentType} · `}
          {formatFileSize(sizeBytes)} · {formatDateTime(uploadedAt)}
        </span>
      </div>
      {status === 'READY' ? (
        // The API authorises the request and redirects to a short-lived storage URL,
        // so the link must target the API route rather than storage.
        <a
          href={attachmentContentPath(id)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Baixar ${filename}`}
          className="text-sm font-medium text-(--brand-accent-ink) underline underline-offset-4"
        >
          {consumer && <DownloadIcon aria-hidden className="mr-1 inline size-4" />}Baixar
        </a>
      ) : (
        <span className="text-sm text-muted-foreground">Envio não concluído</span>
      )}
    </li>
  );
}

export function TicketAttachments({
  ticketId,
  consumer = false,
  enhanced = consumer,
}: TicketAttachmentsProps) {
  const { data, error, isPending, isError, refetch } = useTicketAttachments(ticketId);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Anexos</h2>

      {isPending ? (
        <SkeletonGroup className="flex flex-col gap-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </SkeletonGroup>
      ) : isError ? (
        <QueryError
          message={messageForError(
            error,
            'Não foi possível carregar os anexos. Use o botão Tentar de novo.',
          )}
          onRetry={() => {
            void refetch();
          }}
        />
      ) : data.length === 0 ? (
        enhanced ? (
          <div className="consumer-empty">
            <span className="consumer-icon">
              <FileIcon aria-hidden />
            </span>
            <p>Nenhum anexo neste caso.</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhum anexo neste caso.</p>
        )
      ) : (
        <ul className="divide-y">
          {data.map((attachment) => (
            <AttachmentItem key={attachment.id} attachment={attachment} consumer={enhanced} />
          ))}
        </ul>
      )}
    </section>
  );
}
