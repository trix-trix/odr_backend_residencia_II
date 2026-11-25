import { selectedCompany } from '@/lib/company';
import {
  ApiError,
  COMPANY_HEADER_NAME,
  CsrfResponse,
  IDEMPOTENCY_HEADER_NAME,
  type ErrorCode,
} from '@residencia/contracts';
import type { z } from 'zod';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions {
  /** Starts with `/api`. */
  path: string;
  method?: HttpMethod;
  /** Keys whose value is `undefined` are left out of the URL. */
  query?: Record<string, string | number | boolean | undefined>;
  /** Sent as JSON. */
  body?: unknown;
  /** Sends an `Idempotency-Key` header, reused if the request is retried. */
  idempotent?: boolean;
  idempotencyKey?: string;
  /** Sends `X-Company` when a company is in the URL. Set `false` for company-free endpoints. */
  includeCompany?: boolean;
  signal?: AbortSignal;
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly apiError: ApiError | null;
  readonly code: ErrorCode | undefined;
  readonly fieldErrors: Record<string, string>;
  readonly retryAfterSeconds: number | null;
  readonly correlationId: string | undefined;

  constructor(status: number, apiError: ApiError | null, fallbackMessage: string) {
    super(apiError?.message ?? fallbackMessage);
    this.name = 'ApiRequestError';
    this.status = status;
    this.apiError = apiError;
    this.code = apiError?.code;
    this.fieldErrors = apiError?.fieldErrors ?? {};
    this.retryAfterSeconds = apiError?.retryAfterSeconds ?? null;
    this.correlationId = apiError?.correlationId;
  }
}

let csrfToken: CsrfResponse | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function apiRequest<S extends z.ZodType>(
  options: RequestOptions & { schema: S },
): Promise<z.infer<S>>;
export function apiRequest(options: RequestOptions): Promise<void>;
export async function apiRequest(
  options: RequestOptions & { schema?: z.ZodType },
): Promise<unknown> {
  const {
    path,
    method = 'GET',
    query,
    body,
    idempotent,
    idempotencyKey,
    includeCompany = true,
    signal,
    schema,
  } = options;
  const url = buildUrl(path, query);
  const payload = body === undefined ? undefined : JSON.stringify(body);

  const headers: Record<string, string> = { Accept: 'application/json' };
  const company = includeCompany ? selectedCompany() : null;
  if (company) headers[COMPANY_HEADER_NAME] = company;
  if (payload !== undefined) headers['Content-Type'] = 'application/json';
  // One key for the whole call, so a retry is the same logical request.
  if (idempotent) headers[IDEMPOTENCY_HEADER_NAME] = idempotencyKey ?? crypto.randomUUID();

  const send = async (): Promise<Response> => {
    const requestHeaders = { ...headers };
    if (method !== 'GET') {
      const token = csrfToken ?? (await fetchCsrfToken());
      requestHeaders[token.headerName] = token.token;
    }
    return fetch(url, {
      method,
      credentials: 'include',
      headers: requestHeaders,
      body: payload,
      signal,
    });
  };

  const hadCachedToken = csrfToken !== null;
  let response = await send();
  // The token may be stale, for example after the session rotated in another tab.
  // Retry once with a fresh token; never more.
  if (method !== 'GET' && response.status === 403 && hadCachedToken) {
    resetCsrfToken();
    response = await send();
  }

  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/api/auth/')) {
      sessionExpiredHandler?.();
    }
    throw await toApiRequestError(response);
  }

  if (!schema) return undefined;
  return schema.parse(await response.json());
}

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

/**
 * Login and logout rotate the session, and with it the CSRF token, so callers
 * must reset the cache after either one.
 */
export function resetCsrfToken(): void {
  csrfToken = null;
}

async function fetchCsrfToken(): Promise<CsrfResponse> {
  const response = await fetch('/api/auth/csrf', {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw await toApiRequestError(response);
  const token = CsrfResponse.parse(await response.json());
  csrfToken = token;
  return token;
}

async function toApiRequestError(response: Response): Promise<ApiRequestError> {
  let apiError: ApiError | null = null;
  try {
    const parsed = ApiError.safeParse(await response.json());
    if (parsed.success) apiError = parsed.data;
  } catch {
    // Not JSON: the fallback message stands.
  }
  return new ApiRequestError(
    response.status,
    apiError,
    `Request failed with status ${response.status}`,
  );
}

function buildUrl(path: string, query: RequestOptions['query']): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.append(key, String(value));
  }
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}
