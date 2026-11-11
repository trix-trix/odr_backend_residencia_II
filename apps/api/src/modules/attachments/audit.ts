import type { FastifyBaseLogger, FastifyRequest } from 'fastify';

import type { Account } from '../auth/account';

// What is recorded about a file moving in or out, kept apart from the application log by its
// `audit` binding. It never holds a filename, storage key, account id, CPF, URL or exception
// message: an error is reduced to its class and HTTP status.

interface Subject {
  ticketId?: string | null;
  attachmentId?: string | null;
  sizeBytes?: number | null;
}

type Action = 'upload' | 'download';

const record = (log: FastifyBaseLogger) => log.child({ audit: 'attachment' });

/**
 * Runs `operation` and logs its outcome: `succeeded` names what the result was about (null: nothing to log), `known`
 * what the request already says if it fails. Without `succeeded`, only a rejection is logged
 * (starting an upload is not itself an upload). The error is rethrown untouched.
 */
export async function audited<T>(
  request: FastifyRequest,
  account: Account,
  companyId: string,
  action: Action,
  known: Subject | (() => Promise<Subject>),
  operation: () => Promise<T>,
  succeeded?: (result: T) => Subject | null,
): Promise<T> {
  const log = record(request.log);
  const base = { action, companyId, actorKind: account.kind };
  const field = (subject: Subject) => ({
    ticketId: subject.ticketId ?? null,
    attachmentId: subject.attachmentId ?? null,
    sizeBytes: subject.sizeBytes ?? null,
  });
  let result: T;
  try {
    result = await operation();
  } catch (error) {
    const subject = typeof known === 'function' ? await known().catch(() => ({})) : known;
    const status = (error as { statusCode?: unknown }).statusCode;
    log.warn(
      {
        ...base,
        ...field(subject),
        result: 'REJECTED',
        statusCode: typeof status === 'number' ? status : 500,
        reason: error instanceof Error ? error.constructor.name : typeof error,
      },
      'attachment rejected',
    );
    throw error;
  }
  const subject = succeeded?.(result);
  if (!subject) {
    return result;
  }
  log.info(
    {
      ...base,
      ...field(subject),
      result: action === 'upload' ? 'CREATED' : 'OK',
    },
    action === 'upload' ? 'attachment uploaded' : 'attachment downloaded',
  );
  return result;
}
