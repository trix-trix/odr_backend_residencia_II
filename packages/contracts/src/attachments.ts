import { z } from 'zod';

import { ActorKind } from './enums';

/** The multipart part an upload carries its file in. */
export const ATTACHMENT_PART_NAME = 'file';

/**
 * An attachment's metadata. Exactly one of `ticketId` and `messageId` is set.
 * The storage key is never exposed: the bytes are served only through
 * `GET /api/attachments/{id}/content`.
 */
export const AttachmentResponse = z.object({
  id: z.uuid(),
  ticketId: z.uuid().nullable(),
  messageId: z.uuid().nullable(),
  filename: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int().positive(),
  sha256: z.string(),
  uploadedByKind: ActorKind,
  uploadedAt: z.iso.datetime(),
});
export type AttachmentResponse = z.infer<typeof AttachmentResponse>;

export const AttachmentList = z.array(AttachmentResponse);
export type AttachmentList = z.infer<typeof AttachmentList>;
