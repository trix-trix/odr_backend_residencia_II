import { z } from 'zod';

/**
 * The stable, machine-readable reason an error happened. Clients branch on this,
 * never on `message`. Most are planned: today the API sends no `code`.
 */
export const ErrorCode = z.enum([
  // 400 format
  'INVALID_REQUEST',
  'INVALID_EMAIL',
  'REPORT_TOO_LONG',
  'INVALID_TICKET_TYPE',
  // 401
  'SESSION_EXPIRED',
  'INVALID_CREDENTIALS',
  'INVALID_ACCESS_KEY',
  // 403
  'FORBIDDEN',
  'INVALID_CSRF_TOKEN',
  // 404
  'RESOURCE_NOT_FOUND',
  // 409
  'INVALID_STATE',
  'DUPLICATE_SUBMISSION',
  'AGREEMENT_NOT_PENDING',
  'EMAIL_ALREADY_REGISTERED',
  'ACCEPTANCE_ALREADY_RECORDED',
  'SURVEY_ALREADY_ANSWERED',
  'VERSION_CONFLICT',
  // 410
  'AGREEMENT_EXPIRED',
  'EXPIRED_LINK',
  // 413, 415
  'ATTACHMENT_TOO_LARGE',
  'ATTACHMENT_TYPE_UNSUPPORTED',
  // 422 business rule
  'EMPTY_REPORT',
  'INVALID_CATEGORY',
  'WEAK_PASSWORD',
  'REASON_REQUIRED',
  'JUSTIFICATION_REQUIRED',
  'AI_ITERATION_LIMIT',
  'IDEMPOTENCY_KEY_REUSED',
  'TERMS_HASH_MISMATCH',
  'ATTACHMENT_REQUIRED',
  'ATTACHMENT_CORRUPTED',
  'ATTACHMENT_LIMIT_EXCEEDED',
  'REQUIRED_FIELD_BY_CATEGORY',
  'COMPANY_UNAVAILABLE',
  'INVALID_INCIDENT_DATE',
  'REPORTED_EMPLOYEE_INVALID',
  'INVALID_REPORTS_SECTOR',
  // 429
  'RATE_LIMIT_EXCEEDED',
  'AI_QUOTA_EXCEEDED',
  // 500, 502, 503, 504
  'INTERNAL_ERROR',
  'AI_INVALID_OUTPUT',
  'AI_TIMEOUT',
  'REQUEST_TIMEOUT',
  'SERVICE_UNAVAILABLE',
  'AI_UNAVAILABLE',
  'AUDIT_UNAVAILABLE',
  'STORAGE_UNAVAILABLE',
  'MAINTENANCE_MODE',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** One invalid field in a validation error. `reason` never echoes the value sent. */
export const ErrorDetail = z.object({
  field: z.string(),
  reason: z.enum(['required', 'invalid_format', 'max_length', 'not_allowed']),
});
export type ErrorDetail = z.infer<typeof ErrorDetail>;

/**
 * Every error the API returns. `fieldErrors` maps a request field to the first
 * thing wrong with it, and is empty when the error is not about one field.
 *
 * The optional fields are the planned envelope: they stay absent until the API
 * sends them, so a client must work with only `message` and `fieldErrors`.
 */
export const ApiError = z.object({
  message: z.string(),
  fieldErrors: z.record(z.string(), z.string()),
  code: ErrorCode.optional(),
  correlationId: z.uuid().optional(),
  retryable: z.boolean().optional(),
  retryAfterSeconds: z.number().int().min(0).nullable().optional(),
  details: z.array(ErrorDetail).optional(),
});
export type ApiError = z.infer<typeof ApiError>;
