import type { AttachmentResponse } from '@residencia/contracts';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { attachmentContentPath } from '@/features/attachments/api';
import { useTicketAttachments } from '@/features/attachments/queries';
import { formatDateTime, formatFileSize } from '@/lib/format';
import { messageForError } from '@/lib/error-messages';

type TicketAttachmentsProps = {
  ticketId: string;
};

function AttachmentItem({ attachment }: { attachment: AttachmentResponse }) {
  const { id, filename, sizeBytes, uploadedAt, status } = attachment;

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="break-all">{filename}</span>
        <span className="text-sm text-muted-foreground">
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
          className="text-sm font-medium text-primary underline underline-offset-4"
        >
          Baixar
        </a>
      ) : (
        <span className="text-sm text-muted-foreground">Envio não concluído</span>
      )}
    </li>
  );
}

export function TicketAttachments({ ticketId }: TicketAttachmentsProps) {
  const { data, error, isPending, isError, refetch } = useTicketAttachments(ticketId);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Anexos</h2>

      {isPending ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : isError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>{messageForError(error)}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void refetch();
              }}
            >
              Tentar de novo
            </Button>
          </AlertDescription>
        </Alert>
      ) : data.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum anexo neste caso.</p>
      ) : (
        <ul className="divide-y">
          {data.map((attachment) => (
            <AttachmentItem key={attachment.id} attachment={attachment} />
          ))}
        </ul>
      )}
    </section>
  );
}
