import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useId,
  useLayoutEffect,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { PaperclipIcon, SendIcon, UploadIcon } from 'lucide-react';

import { MESSAGE_MAX_LENGTH, type MessageResponse } from '@residencia/contracts';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { uploadMessageAttachment } from '@/features/attachments/api';
import { conversationKeys, useSendMessage } from '@/features/conversations/queries';
import {
  ATTACHMENT_ALLOWED_TYPES,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_FILES,
  checkAttachment,
} from '@/features/tickets/registration/state';
import { messageForError } from '@/lib/error-messages';
import { formatFileSize } from '@/lib/format';
import { cn } from '@/lib/utils';

type UploadStatus = 'pending' | 'uploading' | 'done' | 'error';

interface Upload {
  file: File;
  status: UploadStatus;
  error: string | null;
}

const ACCEPT = ATTACHMENT_ALLOWED_TYPES.join(',');

const STATUS_LABELS: Record<Exclude<UploadStatus, 'error'>, string> = {
  pending: 'aguardando',
  uploading: 'enviando',
  done: 'enviado',
};

function patchAt(items: Upload[], index: number, patch: Partial<Upload>): Upload[] {
  return items.map((item, i) => (i === index ? { ...item, ...patch } : item));
}

export function MessageComposer({
  conversationId,
  accountId = null,
  closed = false,
  readOnly = null,
  fieldLabel = 'Mensagem',
  submitLabel = 'Enviar',
  onCancel,
  onSent,
  insertedDraft = null,
}: {
  conversationId: string;
  accountId?: string | null;
  closed?: boolean;
  /** Why this account may not write here; null when it may. */
  readOnly?: string | null;
  fieldLabel?: string;
  submitLabel?: string;
  onCancel?: () => void;
  /** Runs only after the message and every selected attachment finish successfully. */
  onSent?: () => void;
  /**
   * Text the person chose to put in the field, such as an AI draft. Each new object replaces the
   * field's text once; it is never sent without the person submitting the form.
   */
  insertedDraft?: { text: string } | null;
}) {
  if (closed) {
    return <p className="text-sm text-muted-foreground">Esta conversa foi encerrada.</p>;
  }
  if (readOnly) {
    return <p className="text-sm text-muted-foreground">{readOnly}</p>;
  }
  return (
    <ComposerForm
      key={JSON.stringify([accountId, conversationId])}
      conversationId={conversationId}
      accountId={accountId}
      fieldLabel={fieldLabel}
      submitLabel={submitLabel}
      onCancel={onCancel}
      onSent={onSent}
      insertedDraft={insertedDraft}
    />
  );
}

function ComposerForm({
  conversationId,
  accountId,
  fieldLabel,
  submitLabel,
  onCancel,
  onSent,
  insertedDraft,
}: {
  conversationId: string;
  accountId: string | null;
  fieldLabel: string;
  submitLabel: string;
  onCancel?: () => void;
  onSent?: () => void;
  insertedDraft: { text: string } | null;
}) {
  const textId = useId();
  const fileInputId = useId();
  const queryClient = useQueryClient();
  const send = useSendMessage(conversationId);
  // The company query client retains the draft during navigation and clears it on logout.
  const draft = useQuery<string>({
    queryKey: conversationKeys.draft(accountId, conversationId),
    queryFn: skipToken,
    gcTime: Infinity,
  });

  const [text, setText] = useState(() => (accountId ? (draft.data ?? '') : ''));
  useLayoutEffect(() => {
    if (accountId) {
      queryClient.setQueryData(conversationKeys.draft(accountId, conversationId), text);
    }
  }, [accountId, conversationId, queryClient, text]);
  const [textError, setTextError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selected, setSelected] = useState<File[]>([]);
  const [rejections, setRejections] = useState<string[]>([]);
  const [messageError, setMessageError] = useState<string | null>(null);
  // The message the attachments belong to; set only once the message exists.
  const [messageId, setMessageId] = useState<string | null>(null);
  // Only the files of the last sent message: finished ones leave the list, failed ones stay.
  const [uploads, setUploads] = useState<Upload[]>([]);
  // Set before the message is sent, so a second submit cannot start while one is running.
  const [busy, setBusy] = useState(false);
  const [attachmentOpen, setAttachmentOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  // Adjusted while rendering rather than in an effect, so the field never shows the old text.
  const [appliedDraft, setAppliedDraft] = useState(insertedDraft);
  if (insertedDraft !== appliedDraft) {
    setAppliedDraft(insertedDraft);
    if (insertedDraft) {
      setText(insertedDraft.text.slice(0, MESSAGE_MAX_LENGTH));
      setTextError(null);
      setFeedback(null);
    }
  }

  function addFiles(chosen: File[]) {
    setFeedback(null);

    const accepted: File[] = [];
    const refused: string[] = [];
    for (const file of chosen) {
      // Each accepted file counts toward the limit for the ones after it.
      const reason = checkAttachment(file, selected.length + accepted.length);
      if (reason === null) {
        accepted.push(file);
      } else {
        refused.push(`${file.name}: ${reason}`);
      }
    }

    setRejections(refused);
    if (accepted.length > 0) {
      setSelected([...selected, ...accepted]);
    }
  }

  function handleSelect(event: ChangeEvent<HTMLInputElement>) {
    addFiles(Array.from(event.currentTarget.files ?? []));
    // Cleared so picking the same file again still fires a change event.
    event.currentTarget.value = '';
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (!attachmentsDisabled) {
      addFiles(Array.from(event.dataTransfer.files));
    }
  }

  // Attachments go up one at a time: the API keys each one to the message id, and
  // a failure is marked on its own file instead of stopping the rest.
  async function uploadFiles(id: string, targets: { index: number; file: File }[]) {
    let failures = 0;
    for (const { index, file } of targets) {
      setUploads((current) => patchAt(current, index, { status: 'uploading', error: null }));
      try {
        await uploadMessageAttachment(id, file);
        setUploads((current) => patchAt(current, index, { status: 'done' }));
      } catch (error) {
        failures += 1;
        const message = messageForError(
          error,
          'Não foi possível enviar este anexo. Tente enviá-lo de novo.',
        );
        setUploads((current) => patchAt(current, index, { status: 'error', error: message }));
      }
    }
    setUploads((current) => current.filter((item) => item.status === 'error'));
    await queryClient.invalidateQueries({ queryKey: conversationKeys.messages(conversationId) });
    return failures;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    if (onSent && uploads.length > 0) {
      setMessageError('Reenvie os anexos pendentes antes de enviar outra resposta.');
      return;
    }
    if (onSent && rejections.length > 0) {
      setMessageError('Revise os arquivos recusados antes de enviar a resposta.');
      return;
    }

    const content = text.trim();
    if (content === '') {
      setTextError('Escreva uma mensagem.');
      return;
    }
    setTextError(null);
    setMessageError(null);
    setFeedback(null);
    setBusy(true);
    try {
      let message: MessageResponse;
      try {
        message = await send.mutateAsync(content);
      } catch (error) {
        // Nothing is cleared, so the person can try again with the same text and files.
        setMessageError(
          messageForError(
            error,
            'Não foi possível enviar sua mensagem. O texto continua aqui; tente de novo.',
          ),
        );
        return;
      }

      // Clear the sent draft even when this composer was left during the request.
      if (accountId) {
        queryClient.setQueryData<string>(
          conversationKeys.draft(accountId, conversationId),
          (draft) => (draft?.trim() === content ? '' : draft),
        );
      }
      // Text typed while the message was in flight stays in the box.
      setText((current) => (current.trim() === content ? '' : current));
      setMessageId(message.id);
      setUploads(selected.map((file) => ({ file, status: 'pending', error: null })));
      const targets = selected.map((file, index) => ({ index, file }));
      setSelected([]);
      setRejections([]);
      if (targets.length > 0) {
        const failures = await uploadFiles(message.id, targets);
        if (failures === 0) {
          setFeedback('Mensagem e anexos enviados.');
          onSent?.();
        }
      } else {
        setFeedback('Mensagem enviada.');
        onSent?.();
      }
    } finally {
      setBusy(false);
    }
  }

  async function retry(index: number) {
    const item = uploads[index];
    if (busy || messageId === null || item?.status !== 'error') return;
    setBusy(true);
    try {
      const otherFailures = uploads.some(
        (upload, itemIndex) => itemIndex !== index && upload.status === 'error',
      );
      const failures = await uploadFiles(messageId, [{ index, file: item.file }]);
      if (failures === 0 && !otherFailures) {
        setFeedback('Anexos enviados.');
        onSent?.();
      }
    } finally {
      setBusy(false);
    }
  }

  const failedCount = uploads.filter((item) => item.status === 'error').length;
  const waitingForUploads = Boolean(onSent && uploads.length > 0);
  const attachmentsDisabled = busy || waitingForUploads;

  const attachmentErrors = rejections.length > 0 && (
    <Alert variant="destructive">
      <AlertDescription>
        <ul className="flex flex-col gap-1 wrap-anywhere">
          {rejections.map((reason, index) => (
            <li key={index}>{reason}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="chat-composer">
      <div className="chat-compose-feedback">
        {!attachmentOpen && attachmentErrors}

        {selected.length > 0 && (
          <ul className="chat-pending">
            {selected.map((file, index) => (
              // Removal is by position, so the index is the only stable key for a File.
              <li key={index} className="chat-pending-file">
                <span className="min-w-0 flex-1 break-all">{file.name}</span>
                <span className="shrink-0 text-muted-foreground">{formatFileSize(file.size)}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Remover ${file.name}`}
                  disabled={busy}
                  onClick={() => setSelected(selected.filter((_, i) => i !== index))}
                >
                  Remover
                </Button>
              </li>
            ))}
          </ul>
        )}

        {uploads.length > 0 && (
          <ul className="chat-pending">
            {uploads.map((item, index) => (
              <li key={index} className="chat-pending-file">
                <span className="min-w-0 flex-1 break-all">{item.file.name}</span>
                {item.status === 'error' ? (
                  <span className="min-w-0 break-words text-destructive">{item.error}</span>
                ) : (
                  <span className="shrink-0 text-muted-foreground">
                    {STATUS_LABELS[item.status]}
                  </span>
                )}
                {item.status === 'error' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void retry(index)}
                  >
                    Tentar de novo
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {!busy && failedCount > 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            A mensagem foi enviada, mas {failedCount} anexo(s) não subiram.
          </p>
        )}

        {!busy && feedback !== null ? (
          <p role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
            {feedback}
          </p>
        ) : null}

        {messageError !== null && (
          <Alert variant="destructive">
            <AlertDescription>{messageError}</AlertDescription>
          </Alert>
        )}
      </div>

      <div className="chat-compose-row">
        <Popover
          open={attachmentOpen}
          onOpenChange={(open) => {
            setAttachmentOpen(open);
            if (!open) setDragging(false);
          }}
        >
          <PopoverTrigger
            render={<Button type="button" variant="outline" size="icon" />}
            aria-label="Ações da mensagem"
            disabled={attachmentsDisabled}
          >
            <PaperclipIcon aria-hidden />
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="start"
            className="max-h-[min(70dvh,24rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto"
          >
            <PopoverTitle>Anexar arquivo</PopoverTitle>
            <PopoverDescription id={`${fileInputId}-limits`}>
              JPEG, PNG, WebP ou PDF · até {ATTACHMENT_MAX_FILES} arquivos de{' '}
              {formatFileSize(ATTACHMENT_MAX_BYTES)} cada.
            </PopoverDescription>
            <div
              onDragOver={(event) => {
                event.preventDefault();
                if (!attachmentsDisabled) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={cn(
                'grid min-w-0 gap-2 rounded-lg border border-dashed p-3',
                dragging ? 'border-primary bg-primary/5' : 'border-border',
              )}
            >
              <Label htmlFor={fileInputId}>
                <UploadIcon className="size-4" aria-hidden />
                Anexar arquivos
              </Label>
              <p className="text-xs text-muted-foreground">
                Arraste os arquivos para esta área ou selecione no dispositivo.
              </p>
              <input
                id={fileInputId}
                type="file"
                multiple
                accept={ACCEPT}
                aria-describedby={`${fileInputId}-limits`}
                disabled={attachmentsDisabled}
                onChange={handleSelect}
                className="w-full min-w-0 rounded-md border p-1.5 text-xs file:mr-2 file:rounded-sm file:bg-muted file:px-2 file:py-1.5 focus-visible:outline-2"
              />
            </div>
            {selected.length > 0 && (
              <p role="status">{selected.length} arquivo(s) selecionado(s)</p>
            )}
            {attachmentErrors}
          </PopoverContent>
        </Popover>
        <Label htmlFor={textId} className="sr-only">
          {fieldLabel}
        </Label>
        <Textarea
          id={textId}
          rows={1}
          placeholder={fieldLabel}
          className="chat-input"
          maxLength={MESSAGE_MAX_LENGTH}
          disabled={waitingForUploads}
          value={text}
          aria-invalid={textError !== null}
          aria-describedby={textError ? `${textId}-error ${textId}-count` : `${textId}-count`}
          onChange={(event) => {
            setText(event.currentTarget.value);
            setFeedback(null);
          }}
        />
        <Button
          type="submit"
          disabled={busy}
          size="icon"
          aria-label={busy ? 'Enviando…' : submitLabel}
          title={submitLabel}
        >
          <SendIcon aria-hidden />
        </Button>
      </div>
      <div className="chat-compose-meta">
        {textError && (
          <p id={`${textId}-error`} role="alert" className="me-auto text-destructive">
            {textError}
          </p>
        )}
        {onCancel && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={busy || Boolean(onSent && messageId !== null)}
            onClick={onCancel}
          >
            Cancelar
          </Button>
        )}
        <span
          id={`${textId}-count`}
          className={text.length === 0 ? 'sr-only' : 'text-xs text-muted-foreground'}
        >
          {text.length} de {MESSAGE_MAX_LENGTH} caracteres
        </span>
      </div>
    </form>
  );
}
