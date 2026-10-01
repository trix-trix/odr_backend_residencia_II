import {
  AttachmentList,
  AttachmentResponse,
  CreateUploadRequest,
  CreateUploadResponse,
} from '@residencia/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { Attachment } from '../../db/schema';
import { accountOf } from '../../plugins/auth';
import { rateLimit } from '../../plugins/rate-limit';
import { scheduleMaintenance } from './maintenance';
import {
  completeUpload,
  downloadUrl,
  getAttachment,
  listMessageAttachments,
  listTicketAttachments,
  startMessageUpload,
  startTicketUpload,
} from './uploads';

const toResponse = (file: Attachment): AttachmentResponse => ({
  id: file.id,
  ticketId: file.ticketId,
  messageId: file.messageId,
  status: file.status,
  filename: file.filename,
  contentType: file.contentType,
  sizeBytes: file.sizeBytes,
  sha256: file.sha256,
  uploadedByKind: file.uploadedByKind,
  uploadedAt: file.uploadedAt.toISOString(),
});

const ticketParams = z.object({ ticketId: z.uuid() });
const messageParams = z.object({ messageId: z.uuid() });
const attachmentParams = z.object({ attachmentId: z.uuid() });

export const attachmentRoutes: FastifyPluginAsyncZod = async (app) => {
  const { uploadRateLimit, maintenanceIntervalSeconds } = app.config.attachments;
  scheduleMaintenance(app, maintenanceIntervalSeconds);

  const limitUploads = rateLimit(app, { name: 'uploads', max: uploadRateLimit, windowSeconds: 60 });

  const started = (result: Awaited<ReturnType<typeof startTicketUpload>>) => ({
    attachment: toResponse(result.attachment),
    upload: { ...result.upload, expiresAt: result.upload.expiresAt.toISOString() },
  });

  app.post(
    '/api/tickets/:ticketId/attachments',
    {
      preHandler: limitUploads,
      schema: {
        params: ticketParams,
        body: CreateUploadRequest,
        response: { 201: CreateUploadResponse },
      },
    },
    async (request, reply) => {
      const result = await startTicketUpload(
        app,
        accountOf(request),
        request.params.ticketId,
        request.body,
      );
      return reply.code(201).send(started(result));
    },
  );

  app.post(
    '/api/messages/:messageId/attachments',
    {
      preHandler: limitUploads,
      schema: {
        params: messageParams,
        body: CreateUploadRequest,
        response: { 201: CreateUploadResponse },
      },
    },
    async (request, reply) => {
      const result = await startMessageUpload(
        app,
        accountOf(request),
        request.params.messageId,
        request.body,
      );
      return reply.code(201).send(started(result));
    },
  );

  app.post(
    '/api/attachments/:attachmentId/complete',
    { schema: { params: attachmentParams, response: { 200: AttachmentResponse } } },
    async (request) =>
      toResponse(await completeUpload(app, accountOf(request), request.params.attachmentId)),
  );

  app.get(
    '/api/tickets/:ticketId/attachments',
    { schema: { params: ticketParams, response: { 200: AttachmentList } } },
    async (request) =>
      (await listTicketAttachments(app, accountOf(request), request.params.ticketId)).map(
        toResponse,
      ),
  );

  app.get(
    '/api/messages/:messageId/attachments',
    { schema: { params: messageParams, response: { 200: AttachmentList } } },
    async (request) =>
      (await listMessageAttachments(app, accountOf(request), request.params.messageId)).map(
        toResponse,
      ),
  );

  app.get(
    '/api/attachments/:attachmentId',
    { schema: { params: attachmentParams, response: { 200: AttachmentResponse } } },
    async (request) =>
      toResponse(await getAttachment(app, accountOf(request), request.params.attachmentId)),
  );

  // A redirect to a short-lived storage URL, issued after the access check.
  app.get(
    '/api/attachments/:attachmentId/content',
    { schema: { params: attachmentParams } },
    async (request, reply) => {
      const url = await downloadUrl(app, accountOf(request), request.params.attachmentId);
      return reply.header('Cache-Control', 'no-store').redirect(url, 302);
    },
  );
};
