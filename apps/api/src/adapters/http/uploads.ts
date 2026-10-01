import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { stat, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

import { ATTACHMENT_PART_NAME } from '@residencia/contracts';
import type { FastifyRequest } from 'fastify';

import type { IncomingFile } from '../../core/services/attachments';
import { FieldValidationError, MalformedMultipartError } from './errors';

/**
 * Spools the request's `file` part to a temporary file, hands it to `handle`,
 * and removes it afterwards whatever happened.
 *
 * Spooling measures the size before the service sees it, as the servlet
 * container did, and lets the service read the bytes twice: once to recognise
 * the type and once to store them. The multipart limit, one byte past the
 * attachment limit, stops an oversized body without reading it all.
 */
export async function withUpload<T>(
  request: FastifyRequest,
  handle: (file: IncomingFile) => Promise<T>,
): Promise<T> {
  if (!request.isMultipart()) {
    throw new MalformedMultipartError();
  }
  const part = await request.file();
  if (!part || part.fieldname !== ATTACHMENT_PART_NAME) {
    part?.file.resume();
    throw new FieldValidationError({ [ATTACHMENT_PART_NAME]: 'is required' });
  }
  const spool = path.join(tmpdir(), `residencia-upload-${randomBytes(12).toString('hex')}`);
  try {
    await pipeline(part.file, createWriteStream(spool, { flags: 'wx' }));
    const { size } = await stat(spool);
    return await handle({
      filename: part.filename || null,
      size,
      open: () => createReadStream(spool),
    });
  } finally {
    await unlink(spool).catch(() => undefined);
  }
}
