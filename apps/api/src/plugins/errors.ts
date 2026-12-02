import { type ApiError, ErrorCode } from '@residencia/contracts';
import type { FastifyError } from 'fastify';
import fp from 'fastify-plugin';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';

import { databaseErrorLog } from '../db';
import { storageErrorLog } from '../storage/failure';

export const apiError = (
  message: string,
  fieldErrors: Record<string, string> = {},
  code?: ErrorCode,
): ApiError => ({
  message,
  fieldErrors,
  ...(code ? { code } : {}),
});

/**
 * Every error leaves as an ApiError. Errors carrying a 4xx status (httpErrors,
 * Fastify's own body errors) keep their message, as does a 503 created with `expose: true`
 * (the AI routes' "unavailable", logged where it is raised); anything else is logged and
 * reported without detail, since messages may name paths or buckets. A database error is logged
 * without its parameters or query text (see `databaseErrorLog`), whatever module raised it.
 */
export default fp(
  async (app) => {
    app.setErrorHandler((error: FastifyError, request, reply) => {
      if (hasZodFastifySchemaValidationErrors(error)) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of error.validation) {
          const field = issue.instancePath.slice(1).replaceAll('/', '.');
          if (field && !(field in fieldErrors)) {
            fieldErrors[field] = issue.message ?? 'is invalid';
          }
        }
        return reply.code(400).send(apiError('Request validation failed', fieldErrors));
      }
      const status = error.statusCode ?? 500;
      const exposed = status === 503 && (error as { expose?: unknown }).expose === true;
      if ((status >= 400 && status < 500) || exposed) {
        const fieldErrors = (error as { fieldErrors?: Record<string, string> }).fieldErrors;
        // `errorCode`, not Fastify's own `code` (FST_ERR_…), carries a contracts ErrorCode.
        const code = ErrorCode.safeParse((error as { errorCode?: unknown }).errorCode);
        return reply
          .code(status)
          .send(apiError(error.message, fieldErrors, code.success ? code.data : undefined));
      }
      // A failed query's error carries its bound parameters and a storage error its key or path,
      // so each is logged as identifiers or class names only.
      request.log.error(
        { err: databaseErrorLog(error) ?? storageErrorLog(error) ?? error },
        'Unhandled error',
      );
      return reply.code(500).send(apiError('Internal server error'));
    });

    // Only reached after the auth hook, so a visitor gets 401, not a map of paths.
    app.setNotFoundHandler((_request, reply) => reply.code(404).send(apiError('Not found')));
  },
  { name: 'errors' },
);
