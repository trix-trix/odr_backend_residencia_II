import type { ApiError } from '@residencia/contracts';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';

import {
  AttachmentTooLargeError,
  ConflictError,
  ForbiddenError,
  InvalidAttachmentError,
  InvalidCredentialsError,
  NotFoundError,
  StorageError,
  UnsupportedAttachmentTypeError,
} from '../../core/errors';
import { AccessDeniedError, AuthenticationRequiredError } from './access';

export function apiError(message: string, fieldErrors: Record<string, string> = {}): ApiError {
  return { message, fieldErrors };
}

/** A request field was missing or wrong; carries the field so the client can show it. */
export class FieldValidationError extends Error {
  override readonly name = 'FieldValidationError';

  constructor(readonly fieldErrors: Record<string, string>) {
    super('Request validation failed');
  }
}

/** The multipart body could not be read as one. */
export class MalformedMultipartError extends Error {
  override readonly name = 'MalformedMultipartError';

  constructor() {
    super('Malformed multipart request');
  }
}

const STATUS_BY_ERROR: ReadonlyArray<readonly [new (...args: never[]) => Error, number]> = [
  [FieldValidationError, 400],
  [InvalidAttachmentError, 400],
  [MalformedMultipartError, 400],
  [AuthenticationRequiredError, 401],
  [InvalidCredentialsError, 401],
  [AccessDeniedError, 403],
  [ForbiddenError, 403],
  [NotFoundError, 404],
  [ConflictError, 409],
  [AttachmentTooLargeError, 413],
  [UnsupportedAttachmentTypeError, 415],
];

/** Multipart limits the transport hit before any handler could explain them. */
const TOO_LARGE_CODES = new Set([
  'FST_REQ_FILE_TOO_LARGE',
  'FST_PARTS_LIMIT',
  'FST_FILES_LIMIT',
  'FST_FIELDS_LIMIT',
  'FST_ERR_CTP_BODY_TOO_LARGE',
]);

const MALFORMED_MULTIPART_CODES = new Set([
  'FST_INVALID_MULTIPART_CONTENT_TYPE',
  'FST_MULTIPART_INVALID_CONTENT_TYPE',
  'FST_PROTO_VIOLATION',
]);

/**
 * Turns every failure into an `ApiError`. Validation errors are 400, bad
 * credentials 401, denied access and CSRF 403, missing or unreadable records
 * 404, state conflicts 409, oversized uploads 413 and unaccepted types 415.
 * Anything unexpected is logged and reported without detail.
 */
export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of error.validation) {
        const field = issue.instancePath.replace(/^\//, '').replaceAll('/', '.');
        if (field && !(field in fieldErrors)) {
          fieldErrors[field] = issue.message ?? 'is invalid';
        }
      }
      return reply.code(400).send(apiError('Request validation failed', fieldErrors));
    }
    if (error instanceof FieldValidationError) {
      return reply.code(400).send(apiError(error.message, error.fieldErrors));
    }
    for (const [type, status] of STATUS_BY_ERROR) {
      if (error instanceof type) {
        return reply.code(status).send(apiError(error.message));
      }
    }
    if (TOO_LARGE_CODES.has(error.code)) {
      return reply.code(413).send(apiError('The upload is too large'));
    }
    if (MALFORMED_MULTIPART_CODES.has(error.code)) {
      return reply.code(400).send(apiError('Malformed multipart request'));
    }
    if (error instanceof StorageError) {
      // Storage messages can name paths or buckets, so none reaches the client.
      request.log.error({ err: error }, 'Attachment storage failed');
      return reply.code(500).send(apiError('The file could not be stored or read'));
    }
    // Fastify's own refusals: unparseable bodies, unsupported content types.
    if (typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 500) {
      return reply.code(error.statusCode).send(apiError(error.message));
    }
    request.log.error({ err: error }, 'Unhandled error');
    return reply.code(500).send(apiError('Internal server error'));
  });

  // Reached only after the access hook, so a visitor gets 401 rather than
  // learning which paths exist.
  app.setNotFoundHandler((_request, reply) => reply.code(404).send(apiError('Not found')));
}
