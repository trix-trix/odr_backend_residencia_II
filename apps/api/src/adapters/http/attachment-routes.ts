import { AttachmentList, AttachmentResponse } from '@residencia/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { Attachments } from '../../core/services/attachments';
import type { Attachment } from '../../db/schema';
import { toActor } from '../security/principal';
import { principalOf } from './access';
import { withUpload } from './uploads';

/** Nothing a downloaded file contains may run or load anything in this origin. */
const DOWNLOAD_POLICY = "default-src 'none'; sandbox";

/** The storage key is an internal address and never leaves the server. */
function toResponse(attachment: Attachment): AttachmentResponse {
  return {
    id: attachment.id,
    ticketId: attachment.ticketId,
    messageId: attachment.messageId,
    filename: attachment.filename,
    contentType: attachment.contentType,
    sizeBytes: attachment.sizeBytes,
    sha256: attachment.sha256,
    uploadedByKind: attachment.uploadedByKind,
    uploadedAt: attachment.uploadedAt.toISOString(),
  };
}

/**
 * `attachment` with an ASCII fallback name and the exact name in RFC 5987
 * form, so every browser saves it under a name and none renders it.
 */
function contentDisposition(filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

/**
 * Upload, listing and download of the files on a chamado. One file per upload,
 * in the multipart part `file`. Downloads are always attachments under a
 * sandboxing policy, so a stored file is saved rather than rendered here.
 */
export const attachmentRoutes: FastifyPluginAsyncZod<{ attachments: Attachments }> = async (
  app,
  { attachments },
) => {
  app.post(
    '/api/tickets/:ticketId/attachments',
    {
      schema: { params: z.object({ ticketId: z.uuid() }), response: { 201: AttachmentResponse } },
    },
    async (request, reply) => {
      const actor = toActor(principalOf(request));
      const created = await withUpload(request, (file) =>
        attachments.attachToTicket(actor, request.params.ticketId, file),
      );
      return reply
        .code(201)
        .header('Location', `/api/attachments/${created.id}`)
        .send(toResponse(created));
    },
  );

  app.get(
    '/api/tickets/:ticketId/attachments',
    { schema: { params: z.object({ ticketId: z.uuid() }), response: { 200: AttachmentList } } },
    async (request) => {
      const actor = toActor(principalOf(request));
      return (await attachments.listForTicket(actor, request.params.ticketId)).map(toResponse);
    },
  );

  app.post(
    '/api/messages/:messageId/attachments',
    {
      schema: { params: z.object({ messageId: z.uuid() }), response: { 201: AttachmentResponse } },
    },
    async (request, reply) => {
      const actor = toActor(principalOf(request));
      const created = await withUpload(request, (file) =>
        attachments.attachToMessage(actor, request.params.messageId, file),
      );
      return reply
        .code(201)
        .header('Location', `/api/attachments/${created.id}`)
        .send(toResponse(created));
    },
  );

  app.get(
    '/api/messages/:messageId/attachments',
    { schema: { params: z.object({ messageId: z.uuid() }), response: { 200: AttachmentList } } },
    async (request) => {
      const actor = toActor(principalOf(request));
      return (await attachments.listForMessage(actor, request.params.messageId)).map(toResponse);
    },
  );

  app.get(
    '/api/attachments/:attachmentId',
    {
      schema: {
        params: z.object({ attachmentId: z.uuid() }),
        response: { 200: AttachmentResponse },
      },
    },
    async (request) => {
      const actor = toActor(principalOf(request));
      return toResponse(await attachments.get(actor, request.params.attachmentId));
    },
  );

  app.get(
    '/api/attachments/:attachmentId/content',
    { schema: { params: z.object({ attachmentId: z.uuid() }) } },
    async (request, reply) => {
      const actor = toActor(principalOf(request));
      const stored = await attachments.open(actor, request.params.attachmentId);
      return reply
        .header('Content-Type', stored.attachment.contentType)
        .header('Content-Length', stored.attachment.sizeBytes)
        .header('Content-Disposition', contentDisposition(stored.attachment.filename))
        .header('Content-Security-Policy', DOWNLOAD_POLICY)
        .header('Cache-Control', 'no-store, private')
        .send(stored.content);
    },
  );
};
