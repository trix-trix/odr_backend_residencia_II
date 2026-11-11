import { useCallback, useRef, useState } from 'react';

import { uploadTicketAttachment } from '@/features/attachments/api';
import { messageForError } from '@/lib/error-messages';

import type { UploadItem } from './uploads';

function toPending(files: readonly File[]): UploadItem[] {
  return files.map((file): UploadItem => ({ file, status: 'pending', error: null }));
}

function sameFiles(a: readonly File[], b: readonly File[]): boolean {
  return a.length === b.length && a.every((file, index) => file === b[index]);
}

function patchItem(items: UploadItem[], index: number, patch: Partial<UploadItem>): UploadItem[] {
  return items.map((item, i) => (i === index ? { ...item, ...patch } : item));
}

/**
 * Sends the files of a chamado that was just created, one at a time. A failure
 * does not undo the registration: that file is marked with its reason and the
 * rest still go out; `retry` sends it again.
 */
export function useAttachmentUploads(files: readonly File[]) {
  const [input, setInput] = useState(files);
  const [items, setItems] = useState<UploadItem[]>(() => toPending(files));
  const [started, setStarted] = useState(false);
  const [running, setRunning] = useState(false);
  const ticketIdRef = useRef<string | null>(null);

  // Before `start`, a new list of files replaces the items. This runs during render
  // so the first paint already shows the new list.
  if (!started && !sameFiles(input, files)) {
    setInput(files);
    setItems(toPending(files));
  }

  const sendOne = useCallback(async (index: number, file: File, ticketId: string) => {
    setItems((current) => patchItem(current, index, { status: 'uploading', error: null }));
    try {
      await uploadTicketAttachment(ticketId, file);
      setItems((current) => patchItem(current, index, { status: 'done', error: null }));
    } catch (error) {
      const message = messageForError(
        error,
        'Não foi possível enviar este arquivo. Remova-o ou tente enviá-lo de novo.',
      );
      setItems((current) => patchItem(current, index, { status: 'error', error: message }));
    }
  }, []);

  const start = useCallback(
    async (ticketId: string) => {
      ticketIdRef.current = ticketId;
      setStarted(true);
      setRunning(true);
      for (const [index, item] of items.entries()) {
        await sendOne(index, item.file, ticketId);
      }
      setRunning(false);
    },
    [items, sendOne],
  );

  const retry = useCallback(
    async (index: number) => {
      const ticketId = ticketIdRef.current;
      const item = items[index];
      if (ticketId === null || item?.status !== 'error') return;
      await sendOne(index, item.file, ticketId);
    },
    [items, sendOne],
  );

  const failedCount = items.filter((item) => item.status === 'error').length;

  return { items, running, failedCount, start, retry };
}
