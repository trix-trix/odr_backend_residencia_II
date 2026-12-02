import { httpErrors } from '@fastify/sensible';
import type { ErrorCode } from '@residencia/contracts';

/** A 409 meaning the row changed since the client read it; the error plugin sends its code. */
export function versionConflict(message: string): Error {
  return Object.assign(httpErrors.conflict(message), {
    errorCode: 'VERSION_CONFLICT' satisfies ErrorCode,
  });
}

/**
 * Refuses an update whose client read an older version of the row. `undefined` means the client
 * sent none, which skips the check; `null` stands for a row that does not exist yet.
 */
export function assertExpectedVersion(
  expected: number | null | undefined,
  current: number | null,
  message: string,
): void {
  if (expected !== undefined && expected !== current) {
    throw versionConflict(message);
  }
}
