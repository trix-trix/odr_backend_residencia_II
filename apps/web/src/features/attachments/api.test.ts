import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { AttachmentResponse, CreateUploadResponse } from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

import {
  attachmentContentPath,
  completeUpload,
  getAttachment,
  listMessageAttachments,
  listTicketAttachments,
  putToStorage,
  requestMessageUpload,
  requestTicketUpload,
  uploadMessageAttachment,
  uploadTicketAttachment,
} from './api';

vi.mock('@/lib/api/client', () => ({ apiRequest: vi.fn() }));

const apiRequestMock = vi.mocked(apiRequest) as unknown as Mock<
  (options: unknown) => Promise<unknown>
>;
const fetchMock = vi.fn<typeof fetch>();

const ID = '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10';
const NOW = '2026-11-11T12:00:00.000Z';

const attachment = {
  id: ID,
  ticketId: ID,
  messageId: null,
  status: 'PENDING' as const,
  filename: 'foto.png',
  contentType: 'image/png',
  sizeBytes: 1,
  sha256: null,
  uploadedByKind: 'CONSUMER' as const,
  uploadedAt: NOW,
};

const uploadResponse = {
  attachment,
  upload: {
    method: 'PUT' as const,
    url: 'https://storage.example.test/upload/key?signature=abc',
    headers: { 'Content-Type': 'image/png', 'x-amz-checksum-sha256': 'deadbeef' },
    expiresAt: NOW,
  },
};

const request = { filename: 'foto.png', contentType: 'image/png', size: 1 };

beforeEach(() => {
  apiRequestMock.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('requestTicketUpload', () => {
  it('asks the API for a ticket upload target', async () => {
    apiRequestMock.mockResolvedValueOnce(uploadResponse);

    const result = await requestTicketUpload(ID, request);

    expect(apiRequestMock).toHaveBeenCalledWith({
      path: `/api/tickets/${ID}/attachments`,
      method: 'POST',
      body: request,
      schema: CreateUploadResponse,
    });
    expect(result).toEqual(uploadResponse);
  });
});

describe('requestMessageUpload', () => {
  it('asks the API for a message upload target', async () => {
    apiRequestMock.mockResolvedValueOnce(uploadResponse);

    await requestMessageUpload(ID, request);

    expect(apiRequestMock).toHaveBeenCalledWith({
      path: `/api/messages/${ID}/attachments`,
      method: 'POST',
      body: request,
      schema: CreateUploadResponse,
    });
  });
});

describe('putToStorage', () => {
  it('sends the file to the target url with its method and headers and no credentials', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
    const file = new Blob(['x'], { type: 'image/png' });

    await putToStorage(uploadResponse.upload, file);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(uploadResponse.upload.url);
    expect(init).toMatchObject({
      method: 'PUT',
      headers: uploadResponse.upload.headers,
      body: file,
    });
    expect(init).not.toHaveProperty('credentials');
  });

  it('throws when storage refuses the upload', async () => {
    fetchMock.mockResolvedValueOnce(new Response('denied', { status: 403 }));

    await expect(
      putToStorage(uploadResponse.upload, new Blob(['x'], { type: 'image/png' })),
    ).rejects.toThrow('Upload failed with status 403');
  });
});

describe('completeUpload', () => {
  it('confirms the attachment with a POST', async () => {
    apiRequestMock.mockResolvedValueOnce(attachment);

    const result = await completeUpload(ID);

    expect(apiRequestMock).toHaveBeenCalledWith({
      path: `/api/attachments/${ID}/complete`,
      method: 'POST',
      schema: AttachmentResponse,
    });
    expect(result).toEqual(attachment);
  });
});

describe('reads', () => {
  it('lists ticket and message attachments and reads one attachment', async () => {
    apiRequestMock.mockResolvedValue([attachment]);

    await listTicketAttachments(ID);
    await listMessageAttachments(ID);
    await getAttachment(ID);

    expect(apiRequestMock.mock.calls.map(([options]) => options)).toEqual([
      expect.objectContaining({ path: `/api/tickets/${ID}/attachments` }),
      expect.objectContaining({ path: `/api/messages/${ID}/attachments` }),
      expect.objectContaining({ path: `/api/attachments/${ID}` }),
    ]);
  });
});

describe('attachmentContentPath', () => {
  it('returns the redirecting content path for a link', () => {
    expect(attachmentContentPath('abc')).toBe('/api/attachments/abc/content');
  });

  it('names the company, because a plain link cannot send the header', () => {
    vi.stubGlobal('window', { location: { pathname: '/e/minha-empresa/reclamacoes' } });
    try {
      expect(attachmentContentPath('abc')).toBe(
        '/api/attachments/abc/content?company=minha-empresa',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('uploadTicketAttachment', () => {
  it('requests, uploads and then confirms, in that order', async () => {
    apiRequestMock.mockResolvedValueOnce(uploadResponse).mockResolvedValueOnce(attachment);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
    const file = new File(['x'], 'foto.png', { type: 'image/png' });

    const result = await uploadTicketAttachment(ID, file);

    expect(apiRequestMock.mock.calls[0]?.[0]).toMatchObject({
      path: `/api/tickets/${ID}/attachments`,
      body: request,
    });
    expect(apiRequestMock.mock.calls[1]?.[0]).toMatchObject({
      path: `/api/attachments/${ID}/complete`,
    });
    const requestOrder = apiRequestMock.mock.invocationCallOrder[0] ?? 0;
    const putOrder = fetchMock.mock.invocationCallOrder[0] ?? 0;
    const completeOrder = apiRequestMock.mock.invocationCallOrder[1] ?? 0;
    expect(requestOrder).toBeLessThan(putOrder);
    expect(putOrder).toBeLessThan(completeOrder);
    expect(result).toEqual(attachment);
  });

  it('does not confirm when the upload fails', async () => {
    apiRequestMock.mockResolvedValueOnce(uploadResponse);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    const file = new File(['x'], 'foto.png', { type: 'image/png' });

    await expect(uploadTicketAttachment(ID, file)).rejects.toThrow('Upload failed with status 403');
    expect(apiRequestMock).toHaveBeenCalledTimes(1);
  });
});

describe('uploadMessageAttachment', () => {
  it('uses the message upload target and confirms the attachment', async () => {
    apiRequestMock.mockResolvedValueOnce(uploadResponse).mockResolvedValueOnce(attachment);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }));
    const file = new File(['x'], 'foto.png', { type: 'image/png' });

    const result = await uploadMessageAttachment(ID, file);

    expect(apiRequestMock.mock.calls[0]?.[0]).toMatchObject({
      path: `/api/messages/${ID}/attachments`,
      body: request,
    });
    expect(apiRequestMock.mock.calls[1]?.[0]).toMatchObject({
      path: `/api/attachments/${ID}/complete`,
    });
    expect(result).toEqual(attachment);
  });
});
