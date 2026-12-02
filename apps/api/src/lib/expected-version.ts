import { httpErrors } from '@fastify/sensible';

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
    throw httpErrors.conflict(message);
  }
}
