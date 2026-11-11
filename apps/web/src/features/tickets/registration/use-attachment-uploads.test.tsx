// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import type { AttachmentResponse } from '@residencia/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { uploadTicketAttachment } from '@/features/attachments/api';
import { ApiRequestError } from '@/lib/api/client';

import { useAttachmentUploads } from './use-attachment-uploads';

vi.mock('@/features/attachments/api', () => ({ uploadTicketAttachment: vi.fn() }));

const upload = vi.mocked(uploadTicketAttachment);

const a = new File(['a'], 'a.png', { type: 'image/png' });
const b = new File(['b'], 'b.png', { type: 'image/png' });
const c = new File(['c'], 'c.pdf', { type: 'application/pdf' });
// One array for every render, so the hook sees the same files.
const FILES = [a, b, c];

const UNSUPPORTED_TYPE =
  'Esse formato de arquivo não é aceito. Formatos permitidos: JPEG, PNG, WebP e PDF.';

function unsupportedType() {
  return new ApiRequestError(
    415,
    { message: 'x', fieldErrors: {}, code: 'ATTACHMENT_TYPE_UNSUPPORTED' },
    'x',
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  upload.mockReset();
  upload.mockResolvedValue({} as AttachmentResponse);
});

describe('useAttachmentUploads', () => {
  it('starts with one pending item per file and nothing running', () => {
    const { result } = renderHook(() => useAttachmentUploads(FILES));

    expect(result.current.items.map((item) => item.status)).toEqual([
      'pending',
      'pending',
      'pending',
    ]);
    expect(result.current.items.map((item) => item.error)).toEqual([null, null, null]);
    expect(result.current.failedCount).toBe(0);
    expect(result.current.running).toBe(false);
  });

  it('sends every file in order and ends with all of them done', async () => {
    const { result } = renderHook(() => useAttachmentUploads(FILES));

    await act(() => result.current.start('t1'));

    expect(upload).toHaveBeenCalledTimes(3);
    expect(upload.mock.calls).toEqual([
      ['t1', a],
      ['t1', b],
      ['t1', c],
    ]);
    expect(result.current.items.map((item) => item.status)).toEqual(['done', 'done', 'done']);
    expect(result.current.running).toBe(false);
  });

  it('sends one file at a time, waiting for each before the next', async () => {
    const first = deferred<AttachmentResponse>();
    const second = deferred<AttachmentResponse>();
    upload.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => useAttachmentUploads(FILES));

    act(() => {
      void result.current.start('t1');
    });

    expect(upload).toHaveBeenCalledTimes(1);
    expect(result.current.items[0]?.status).toBe('uploading');
    expect(result.current.running).toBe(true);

    await act(async () => {
      first.resolve({} as AttachmentResponse);
    });
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
    expect(result.current.items[0]?.status).toBe('done');
    expect(result.current.items[1]?.status).toBe('uploading');

    await act(async () => {
      second.resolve({} as AttachmentResponse);
    });
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(3));
  });

  it('marks the failed file with its reason and still sends the rest', async () => {
    upload
      .mockResolvedValueOnce({} as AttachmentResponse)
      .mockRejectedValueOnce(unsupportedType())
      .mockResolvedValueOnce({} as AttachmentResponse);
    const { result } = renderHook(() => useAttachmentUploads(FILES));

    await act(() => result.current.start('t1'));

    expect(result.current.items.map((item) => item.status)).toEqual(['done', 'error', 'done']);
    expect(result.current.items[1]?.error).toBe(UNSUPPORTED_TYPE);
    expect(result.current.failedCount).toBe(1);
    expect(result.current.running).toBe(false);
  });

  it('retries only the failed file and clears the failure when it succeeds', async () => {
    upload
      .mockResolvedValueOnce({} as AttachmentResponse)
      .mockRejectedValueOnce(unsupportedType())
      .mockResolvedValueOnce({} as AttachmentResponse)
      .mockResolvedValueOnce({} as AttachmentResponse);
    const { result } = renderHook(() => useAttachmentUploads(FILES));
    await act(() => result.current.start('t1'));

    await act(() => result.current.retry(1));

    expect(upload).toHaveBeenCalledTimes(4);
    expect(upload.mock.calls[3]).toEqual(['t1', b]);
    expect(result.current.items.map((item) => item.status)).toEqual(['done', 'done', 'done']);
    expect(result.current.items[1]?.error).toBeNull();
    expect(result.current.failedCount).toBe(0);
  });

  it('does not call the API when retrying an item that is not in error', async () => {
    const { result } = renderHook(() => useAttachmentUploads(FILES));
    await act(() => result.current.start('t1'));
    upload.mockClear();

    await act(() => result.current.retry(0));

    expect(upload).not.toHaveBeenCalled();
  });

  it('finishes without calling the API when there are no files', async () => {
    const { result } = renderHook(() => useAttachmentUploads([]));

    await act(() => result.current.start('t1'));

    expect(upload).not.toHaveBeenCalled();
    expect(result.current.items).toEqual([]);
    expect(result.current.running).toBe(false);
  });
});
