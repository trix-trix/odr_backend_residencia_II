import { z } from 'zod';

import { ActorKind } from './enums';

/** Passwords anyone chooses, consumer or staff. */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

/** A password being set: long enough to resist guessing, bounded so hashing stays cheap. */
export const NewPassword = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

/**
 * Header carrying the client's key for a POST that must not run twice. Read by
 * ticket submission: the same key and body replay the first response, the same
 * key with another body is a 409.
 */
export const IDEMPOTENCY_HEADER_NAME = 'Idempotency-Key';

/** The header as the server sees it, where names are lowercase. */
export const IDEMPOTENCY_HEADER_KEY = IDEMPOTENCY_HEADER_NAME.toLowerCase() as Lowercase<
  typeof IDEMPOTENCY_HEADER_NAME
>;

export const IdempotencyHeaders = z
  .object({ [IDEMPOTENCY_HEADER_KEY]: z.uuid().optional() })
  .loose();
export type IdempotencyHeaders = z.infer<typeof IdempotencyHeaders>;

export const PAGE_SIZE_DEFAULT = 20;
export const PAGE_SIZE_MAX = 100;

/** Offset pagination for lists the caller pages through. `page` starts at 1. */
export const PageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(PAGE_SIZE_DEFAULT),
});
export type PageQuery = z.infer<typeof PageQuery>;

export const PageInfo = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});
export type PageInfo = z.infer<typeof PageInfo>;

/** The response shape of an offset-paginated list of `item`. */
export function pageOf<T extends z.ZodType>(item: T) {
  return z.object({ data: z.array(item), pagination: PageInfo });
}

/** Cursor pagination for long, append-only lists such as messages. */
export const CursorQuery = z.object({
  cursor: z.string().min(1).max(256).optional(),
  pageSize: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(PAGE_SIZE_DEFAULT),
});
export type CursorQuery = z.infer<typeof CursorQuery>;

/** The response shape of a cursor-paginated list; `nextCursor` is null on the last page. */
export function cursorPageOf<T extends z.ZodType>(item: T) {
  return z.object({ data: z.array(item), nextCursor: z.string().nullable() });
}

/** A path parameter that names one record. */
export const IdParam = z.object({ id: z.uuid() });
export type IdParam = z.infer<typeof IdParam>;

/** An optional inclusive date range, on whichever timestamp a list documents. */
export const DateRangeQuery = z.object({
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
});
export type DateRangeQuery = z.infer<typeof DateRangeQuery>;

/**
 * A successful response that still carries a caveat, such as the AI being
 * unavailable. `mode: 'degraded'` means the request worked without that feature.
 */
export const ResponseWarning = z.object({
  code: z.string(),
  mode: z.literal('degraded').optional(),
});
export type ResponseWarning = z.infer<typeof ResponseWarning>;

/**
 * Who did something, safe to show. `name` is null for a system action and for
 * an anonymous consumer, whose identity is never exposed.
 */
export const ActorRef = z.object({
  kind: ActorKind,
  id: z.uuid().nullable(),
  name: z.string().nullable(),
});
export type ActorRef = z.infer<typeof ActorRef>;

/**
 * A row's optimistic-concurrency version, returned with records an administrator edits. An update
 * that sends it is refused with 409 when the row has changed since it was read; omitting it skips
 * the check.
 */
export const RowVersion = z.number().int().min(0);

/** For a PATCH refinement: true when the body changes something besides the expected version. */
export function changesSomething(value: object): boolean {
  return Object.keys(value).some((key) => key !== 'version');
}
