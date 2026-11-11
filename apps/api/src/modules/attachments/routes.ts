import {
  AttachmentList,
  AttachmentResponse,
  CreateUploadRequest,
  CreateUploadResponse,
} from '@residencia/contracts';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { Attachment } from '../../db/schema';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import { rateLimit } from '../../plugins/rate-limit';
import { audited } from './audit';
import { scheduleMaintenance } from './maintenance';
import {
  completeUpload,
  ticketIdOfMessage,
  downloadUrl,
  getAttachment,
  listMessageAttachments,
  listTicketAttachments,
  startMessageUpload,
  startTicketUpload,
} from './uploads';

export const toResponse = (file: Attachment): AttachmentResponse => ({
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

  // The company is the request's, never a client-supplied id; the storage key and the
  // row-level security of every query follow from it.
  const depsOf = (request: FastifyRequest) => ({
    db: app.db,
    storage: app.storage,
    config: app.config,
    companyId: companyOf(request).id,
  });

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
      const deps = depsOf(request);
      const account = accountOf(request);
      const { ticketId } = request.params;
      const result = await audited(
        request,
        account,
        deps.companyId,
        'upload',
        { ticketId, sizeBytes: request.body.size },
        () => startTicketUpload(deps, account, ticketId, request.body),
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
      const deps = depsOf(request);
      const account = accountOf(request);
      const { messageId } = request.params;
      const result = await audited(
        request,
        account,
        deps.companyId,
        'upload',
        async () => ({
          ticketId: await ticketIdOfMessage(deps, messageId),
          sizeBytes: request.body.size,
        }),
        () => startMessageUpload(deps, account, messageId, request.body),
      );
      return reply.code(201).send(started(result));
    },
  );

  app.post(
    '/api/attachments/:attachmentId/complete',
    { schema: { params: attachmentParams, response: { 200: AttachmentResponse } } },
    async (request) => {
      const deps = depsOf(request);
      const account = accountOf(request);
      const { attachmentId } = request.params;
      const completed = await audited(
        request,
        account,
        deps.companyId,
        'upload',
        { attachmentId },
        () => completeUpload(deps, account, attachmentId),
        // A repeat of an earlier confirmation is not another upload.
        (result) =>
          result.created
            ? {
                ticketId: result.ticketId,
                attachmentId: result.file.id,
                sizeBytes: result.file.sizeBytes,
              }
            : null,
      );
      return toResponse(completed.file);
    },
  );

  app.get(
    '/api/tickets/:ticketId/attachments',
    { schema: { params: ticketParams, response: { 200: AttachmentList } } },
    async (request) =>
      (
        await listTicketAttachments(depsOf(request), accountOf(request), request.params.ticketId)
      ).map(toResponse),
  );

  app.get(
    '/api/messages/:messageId/attachments',
    { schema: { params: messageParams, response: { 200: AttachmentList } } },
    async (request) =>
      (
        await listMessageAttachments(depsOf(request), accountOf(request), request.params.messageId)
      ).map(toResponse),
  );

  app.get(
    '/api/attachments/:attachmentId',
    { schema: { params: attachmentParams, response: { 200: AttachmentResponse } } },
    async (request) =>
      toResponse(
        await getAttachment(depsOf(request), accountOf(request), request.params.attachmentId),
      ),
  );

  // A redirect to a short-lived storage URL, issued after the access check. The browser opens it
  // as a plain link, which cannot send X-Company, so the company may ride in `?company=<slug>`.
  // The session must still belong to that company.
  app.get(
    '/api/attachments/:attachmentId/content',
    {
      config: { company: 'query' },
      schema: {
        params: attachmentParams,
        querystring: z.object({ company: z.string().optional() }),
      },
    },
    async (request, reply) => {
      const deps = depsOf(request);
      const account = accountOf(request);
      const { attachmentId } = request.params;
      const { url } = await audited(
        request,
        account,
        deps.companyId,
        'download',
        { attachmentId },
        () => downloadUrl(deps, account, attachmentId),
        ({ attachment: file, ticketId }) => ({
          ticketId,
          attachmentId: file.id,
          sizeBytes: file.sizeBytes,
        }),
      );
      return reply.header('Cache-Control', 'no-store').redirect(url, 302);
    },
  );
};
