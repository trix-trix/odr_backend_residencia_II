import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type ChangeEvent, type FormEvent } from 'react';

import { MESSAGE_MAX_LENGTH, type MessageResponse } from '@residencia/contracts';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { uploadMessageAttachment } from '@/features/attachments/api';
import { conversationKeys, useSendMessage } from '@/features/conversations/queries';
import { ATTACHMENT_ALLOWED_TYPES, checkAttachment } from '@/features/tickets/registration/state';
import { messageForError } from '@/lib/error-messages';
import { formatFileSize } from '@/lib/format';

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
  closed = false,
  readOnly = null,
}: {
  conversationId: string;
  closed?: boolean;
  /** Why this account may not write here; null when it may. */
  readOnly?: string | null;
}) {
  if (closed) {
    return <p className="text-sm text-muted-foreground">Esta conversa foi encerrada.</p>;
  }
  if (readOnly) {
    return <p className="text-sm text-muted-foreground">{readOnly}</p>;
  }
  return <ComposerForm conversationId={conversationId} />;
}

function ComposerForm({ conversationId }: { conversationId: string }) {
  const textId = useId();
  const fileInputId = useId();
  const queryClient = useQueryClient();
  const send = useSendMessage(conversationId);

  const [text, setText] = useState('');
  const [textError, setTextError] = useState<string | null>(null);
  const [selected, setSelected] = useState<File[]>([]);
  const [rejections, setRejections] = useState<string[]>([]);
  const [messageError, setMessageError] = useState<string | null>(null);
  // The message the attachments belong to; set only once the message exists.
  const [messageId, setMessageId] = useState<string | null>(null);
  // Only the files of the last sent message: finished ones leave the list, failed ones stay.
  const [uploads, setUploads] = useState<Upload[]>([]);
  // Set before the message is sent, so a second submit cannot start while one is running.
  const [busy, setBusy] = useState(false);

  function handleSelect(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.currentTarget.files ?? []);
    // Cleared so picking the same file again still fires a change event.
    event.currentTarget.value = '';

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

  // Attachments go up one at a time: the API keys each one to the message id, and
  // a failure is marked on its own file instead of stopping the rest.
  async function uploadFiles(id: string, targets: { index: number; file: File }[]) {
    for (const { index, file } of targets) {
      setUploads((current) => patchAt(current, index, { status: 'uploading', error: null }));
      try {
        await uploadMessageAttachment(id, file);
        setUploads((current) => patchAt(current, index, { status: 'done' }));
      } catch (error) {
        const message = messageForError(
          error,
          'Não foi possível enviar este anexo. Tente enviá-lo de novo.',
        );
        setUploads((current) => patchAt(current, index, { status: 'error', error: message }));
      }
    }
    setUploads((current) => current.filter((item) => item.status === 'error'));
    await queryClient.invalidateQueries({ queryKey: conversationKeys.messages(conversationId) });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const content = text.trim();
    if (content === '') {
      setTextError('Escreva uma mensagem.');
      return;
    }
    setTextError(null);
    setMessageError(null);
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

      // Text typed while the message was in flight stays in the box.
      setText((current) => (current.trim() === content ? '' : current));
      setMessageId(message.id);
      setUploads(selected.map((file) => ({ file, status: 'pending', error: null })));
      const targets = selected.map((file, index) => ({ index, file }));
      setSelected([]);
      setRejections([]);
      if (targets.length > 0) {
        await uploadFiles(message.id, targets);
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
      await uploadFiles(messageId, [{ index, file: item.file }]);
    } finally {
      setBusy(false);
    }
  }

  const failedCount = uploads.filter((item) => item.status === 'error').length;

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor={textId}>Mensagem</Label>
        <Textarea
          id={textId}
          rows={3}
          maxLength={MESSAGE_MAX_LENGTH}
          value={text}
          aria-invalid={textError !== null}
          onChange={(event) => setText(event.currentTarget.value)}
        />
        <div className="flex items-start justify-between gap-3 text-sm text-muted-foreground">
          {textError !== null ? (
            <p role="alert" className="text-destructive">
              {textError}
            </p>
          ) : (
            <span />
          )}
          <span className="shrink-0">
            {text.length} de {MESSAGE_MAX_LENGTH} caracteres
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor={fileInputId}>Anexar arquivos</Label>
        <input
          id={fileInputId}
          type="file"
          multiple
          accept={ACCEPT}
          disabled={busy}
          onChange={handleSelect}
          className="text-sm file:mr-3 file:rounded-lg file:border file:bg-background file:px-2.5 file:py-1"
        />
      </div>

      {rejections.length > 0 && (
        <Alert variant="destructive">
          <AlertDescription>
            <ul className="flex flex-col gap-1">
              {rejections.map((reason, index) => (
                // The same name can be refused twice, so the index is the key.
                <li key={index}>{reason}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {selected.length > 0 && (
        <ul className="flex flex-col gap-2">
          {selected.map((file, index) => (
            // Removal is by position, so the index is the only stable key for a File.
            <li key={index} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{file.name}</span>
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
        <ul className="flex flex-col gap-2">
          {uploads.map((item, index) => (
            <li key={index} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{item.file.name}</span>
              {item.status === 'error' ? (
                <span className="shrink-0 text-destructive">{item.error}</span>
              ) : (
                <span className="shrink-0 text-muted-foreground">{STATUS_LABELS[item.status]}</span>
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

      {messageError !== null && (
        <Alert variant="destructive">
          <AlertDescription>{messageError}</AlertDescription>
        </Alert>
      )}

      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? 'Enviando…' : 'Enviar'}
        </Button>
      </div>
    </form>
  );
}
