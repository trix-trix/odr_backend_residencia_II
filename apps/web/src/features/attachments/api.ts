import {
  AttachmentList,
  AttachmentResponse,
  CreateUploadResponse,
  type CreateUploadRequest,
  type UploadTarget,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';
import { selectedCompany } from '@/lib/company';

export function requestTicketUpload(
  ticketId: string,
  request: CreateUploadRequest,
): Promise<CreateUploadResponse> {
  return apiRequest({
    path: `/api/tickets/${encodeURIComponent(ticketId)}/attachments`,
    method: 'POST',
    body: request,
    schema: CreateUploadResponse,
  });
}

export function requestMessageUpload(
  messageId: string,
  request: CreateUploadRequest,
): Promise<CreateUploadResponse> {
  return apiRequest({
    path: `/api/messages/${encodeURIComponent(messageId)}/attachments`,
    method: 'POST',
    body: request,
    schema: CreateUploadResponse,
  });
}

/**
 * Sends no cookie and no extra header: the storage signature covers the headers
 * the API returned, so adding any would make the upload fail.
 */
export async function putToStorage(
  target: UploadTarget,
  file: Blob,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(target.url, {
    method: target.method,
    headers: target.headers,
    body: file,
    signal,
  });
  if (!response.ok) {
    throw new Error(`Upload failed with status ${response.status}`);
  }
}

export function completeUpload(attachmentId: string): Promise<AttachmentResponse> {
  return apiRequest({
    path: `/api/attachments/${encodeURIComponent(attachmentId)}/complete`,
    method: 'POST',
    schema: AttachmentResponse,
  });
}

export function listTicketAttachments(ticketId: string): Promise<AttachmentList> {
  return apiRequest({
    path: `/api/tickets/${encodeURIComponent(ticketId)}/attachments`,
    schema: AttachmentList,
  });
}

export function listMessageAttachments(messageId: string): Promise<AttachmentList> {
  return apiRequest({
    path: `/api/messages/${encodeURIComponent(messageId)}/attachments`,
    schema: AttachmentList,
  });
}

export function getAttachment(attachmentId: string): Promise<AttachmentResponse> {
  return apiRequest({
    path: `/api/attachments/${encodeURIComponent(attachmentId)}`,
    schema: AttachmentResponse,
  });
}

/**
 * A link target: the API answers with a 302 to storage, so never fetch this path. A plain
 * link cannot send `X-Company`, so the company travels in the query string instead.
 */
export function attachmentContentPath(attachmentId: string): string {
  const path = `/api/attachments/${encodeURIComponent(attachmentId)}/content`;
  const company = selectedCompany();
  return company ? `${path}?${new URLSearchParams({ company })}` : path;
}

export async function uploadTicketAttachment(
  ticketId: string,
  file: File,
  signal?: AbortSignal,
): Promise<AttachmentResponse> {
  const response = await requestTicketUpload(ticketId, {
    filename: file.name,
    contentType: file.type,
    size: file.size,
  });
  await putToStorage(response.upload, file, signal);
  return completeUpload(response.attachment.id);
}

export async function uploadMessageAttachment(
  messageId: string,
  file: File,
  signal?: AbortSignal,
): Promise<AttachmentResponse> {
  const response = await requestMessageUpload(messageId, {
    filename: file.name,
    contentType: file.type,
    size: file.size,
  });
  await putToStorage(response.upload, file, signal);
  return completeUpload(response.attachment.id);
}
