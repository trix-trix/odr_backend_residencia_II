import { z } from 'zod';

import { ActorKind } from './enums';

/**
 * PENDING: the upload URL was issued but the file is not confirmed yet. Only
 * the uploader sees it. READY: confirmed and readable by whoever reads the chamado.
 */
export const AttachmentStatus = z.enum(['PENDING', 'READY']);
export type AttachmentStatus = z.infer<typeof AttachmentStatus>;

/** Asks for a URL to upload one file to. The file goes straight to storage, not through the API. */
export const CreateUploadRequest = z.object({
  filename: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(1).max(255),
  size: z.number().int().positive(),
});
export type CreateUploadRequest = z.infer<typeof CreateUploadRequest>;

/**
 * `sha256` is computed after the upload is confirmed and stays null until then.
 * The storage key is never exposed.
 */
export const AttachmentResponse = z.object({
  id: z.uuid(),
  ticketId: z.uuid().nullable(),
  messageId: z.uuid().nullable(),
  status: AttachmentStatus,
  filename: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int().positive(),
  sha256: z.string().nullable(),
  uploadedByKind: ActorKind,
  uploadedAt: z.iso.datetime(),
});
export type AttachmentResponse = z.infer<typeof AttachmentResponse>;

export const AttachmentList = z.array(AttachmentResponse);
export type AttachmentList = z.infer<typeof AttachmentList>;

/**
 * Send the file as the body of `method url`, with exactly these headers and
 * nothing else that changes them, before `expiresAt`. Then confirm it with
 * `POST /api/attachments/{id}/complete`.
 */
export const UploadTarget = z.object({
  method: z.literal('PUT'),
  url: z.string(),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.iso.datetime(),
});
export type UploadTarget = z.infer<typeof UploadTarget>;

export const CreateUploadResponse = z.object({
  attachment: AttachmentResponse,
  upload: UploadTarget,
});
export type CreateUploadResponse = z.infer<typeof CreateUploadResponse>;
