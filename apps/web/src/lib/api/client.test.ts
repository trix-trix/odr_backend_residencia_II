import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { ApiRequestError, apiRequest, resetCsrfToken, setSessionExpiredHandler } from './client';

const SAMPLE_UUID = '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10';
const Item = z.object({ id: z.string() });

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetCsrfToken();
  setSessionExpiredHandler(null);
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function csrf(token: string): Response {
  return json({ headerName: 'X-CSRF-TOKEN', token });
}

function callAt(index: number) {
  const call = fetchMock.mock.calls[index];
  if (!call) throw new Error(`no fetch call at ${index}`);
  const [input, init] = call;
  return { url: String(input), init, headers: new Headers(init?.headers) };
}

async function errorOf(promise: Promise<unknown>): Promise<ApiRequestError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiRequestError) return error;
    throw error;
  }
  throw new Error('expected the request to fail');
}

describe('apiRequest', () => {
  it('sends the selected company on authenticated and public credential requests', async () => {
    vi.stubGlobal('window', { location: { pathname: '/e/acme/reclamacoes' } });
    fetchMock.mockResolvedValueOnce(json({ id: 'ticket-1' }));
    await apiRequest({ path: '/api/tickets/1', schema: Item });
    expect(callAt(0).headers.get('X-Company')).toBe('acme');
    fetchMock.mockResolvedValueOnce(csrf('token-1'));
    fetchMock.mockResolvedValueOnce(json({ id: 'account-1' }));
    await apiRequest({ path: '/api/auth/login', method: 'POST', body: {}, schema: Item });
    expect(callAt(1).headers.has('X-Company')).toBe(false);
    expect(callAt(2).headers.get('X-Company')).toBe('acme');
  });

  it('omits X-Company when includeCompany is false even under a company URL', async () => {
    vi.stubGlobal('window', { location: { pathname: '/e/ghost/' } });
    fetchMock.mockResolvedValueOnce(csrf('token-1'));
    fetchMock.mockResolvedValueOnce(json({ id: 'company-1' }, 201));

    await apiRequest({
      path: '/api/companies',
      method: 'POST',
      body: { slug: 'nova-empresa' },
      schema: Item,
      includeCompany: false,
    });

    expect(callAt(0).url).toBe('/api/auth/csrf');
    expect(callAt(0).headers.has('X-Company')).toBe(false);
    expect(callAt(1).url).toBe('/api/companies');
    expect(callAt(1).headers.has('X-Company')).toBe(false);
    expect(callAt(1).headers.get('X-CSRF-TOKEN')).toBe('token-1');
  });

  it('returns the validated body of a GET and sends the session cookie', async () => {
    fetchMock.mockResolvedValueOnce(json({ id: 'ticket-1' }));

    const result = await apiRequest({ path: '/api/tickets/1', schema: Item });

    expect(result).toEqual({ id: 'ticket-1' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = callAt(0);
    expect(call.init?.credentials).toBe('include');
    expect(call.init?.method).toBe('GET');
    expect(call.headers.get('Accept')).toBe('application/json');
    expect(call.headers.has('Content-Type')).toBe(false);
  });

  it('builds the query string and skips undefined values', async () => {
    fetchMock.mockResolvedValueOnce(json({ id: 'x' }));

    await apiRequest({
      path: '/api/tickets',
      query: { page: 2, status: undefined, open: true, search: 'a b' },
      schema: Item,
    });

    expect(callAt(0).url).toBe('/api/tickets?page=2&open=true&search=a+b');
  });

  it('fetches the CSRF token first and sends it under the returned header name', async () => {
    fetchMock.mockResolvedValueOnce(csrf('token-1'));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    const result = await apiRequest({ path: '/api/tickets', method: 'POST', body: { a: 1 } });

    expect(result).toBeUndefined();
    expect(callAt(0).url).toBe('/api/auth/csrf');
    const post = callAt(1);
    expect(post.url).toBe('/api/tickets');
    expect(post.init?.body).toBe(JSON.stringify({ a: 1 }));
    expect(post.headers.get('Content-Type')).toBe('application/json');
    expect(post.headers.get('X-CSRF-TOKEN')).toBe('token-1');
  });

  it('reuses the cached CSRF token on the next unsafe request', async () => {
    fetchMock.mockResolvedValueOnce(csrf('token-1'));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await apiRequest({ path: '/api/a', method: 'POST' });
    await apiRequest({ path: '/api/b', method: 'DELETE' });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(callAt(2).url).toBe('/api/b');
    expect(callAt(2).headers.get('X-CSRF-TOKEN')).toBe('token-1');
  });

  it('retries once with a fresh token after a 403 on a cached token', async () => {
    fetchMock.mockResolvedValueOnce(csrf('token-1'));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    fetchMock.mockResolvedValueOnce(json({ message: 'csrf' }, 403));
    fetchMock.mockResolvedValueOnce(csrf('token-2'));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await apiRequest({ path: '/api/a', method: 'POST' });
    const result = await apiRequest({ path: '/api/a', method: 'POST' });

    expect(result).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(callAt(2).headers.get('X-CSRF-TOKEN')).toBe('token-1');
    expect(callAt(3).url).toBe('/api/auth/csrf');
    expect(callAt(4).headers.get('X-CSRF-TOKEN')).toBe('token-2');
  });

  it('does not retry a second time when the retry also returns 403', async () => {
    fetchMock.mockResolvedValueOnce(csrf('token-1'));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    fetchMock.mockResolvedValueOnce(json({ message: 'csrf' }, 403));
    fetchMock.mockResolvedValueOnce(csrf('token-2'));
    fetchMock.mockResolvedValueOnce(json({ message: 'csrf again', fieldErrors: {} }, 403));

    await apiRequest({ path: '/api/a', method: 'POST' });
    const error = await errorOf(apiRequest({ path: '/api/a', method: 'POST' }));

    expect(error.status).toBe(403);
    expect(error.message).toBe('csrf again');
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('maps an error body to ApiRequestError fields', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ message: 'm', fieldErrors: { email: 'x' }, code: 'EMPTY_REPORT' }, 422),
    );

    const error = await errorOf(apiRequest({ path: '/api/reports', schema: Item }));

    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error.name).toBe('ApiRequestError');
    expect(error.status).toBe(422);
    expect(error.message).toBe('m');
    expect(error.code).toBe('EMPTY_REPORT');
    expect(error.fieldErrors).toEqual({ email: 'x' });
    expect(error.apiError).toEqual({
      message: 'm',
      fieldErrors: { email: 'x' },
      code: 'EMPTY_REPORT',
    });
  });

  it('falls back to a status message when the error body is not JSON', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>oops</html>', { status: 500 }));

    const error = await errorOf(apiRequest({ path: '/api/tickets', schema: Item }));

    expect(error.apiError).toBeNull();
    expect(error.message).toBe('Request failed with status 500');
    expect(error.fieldErrors).toEqual({});
    expect(error.code).toBeUndefined();
    expect(error.retryAfterSeconds).toBeNull();
  });

  it('resolves undefined for a 204 when no schema is given', async () => {
    fetchMock.mockResolvedValueOnce(csrf('token-1'));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(apiRequest({ path: '/api/auth/logout', method: 'POST' })).resolves.toBeUndefined();
  });

  it('calls the session-expired handler on a 401 outside /api/auth/', async () => {
    const handler = vi.fn();
    setSessionExpiredHandler(handler);
    fetchMock.mockResolvedValueOnce(json({ message: 'expired' }, 401));

    await expect(apiRequest({ path: '/api/tickets', schema: Item })).rejects.toBeInstanceOf(
      ApiRequestError,
    );
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('does not call the session-expired handler for a failed login', async () => {
    const handler = vi.fn();
    setSessionExpiredHandler(handler);
    fetchMock.mockResolvedValueOnce(csrf('token-1'));
    fetchMock.mockResolvedValueOnce(json({ message: 'bad credentials' }, 401));

    const error = await errorOf(
      apiRequest({ path: '/api/auth/login', method: 'POST', body: {}, schema: Item }),
    );

    expect(error.status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
  });

  it('sends an Idempotency-Key only when asked', async () => {
    const randomUUID = vi.spyOn(crypto, 'randomUUID').mockReturnValue(SAMPLE_UUID);
    try {
      fetchMock.mockResolvedValueOnce(csrf('token-1'));
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

      await apiRequest({ path: '/api/a', method: 'POST', idempotent: true });
      await apiRequest({ path: '/api/a', method: 'POST' });

      expect(callAt(1).headers.get('Idempotency-Key')).toBe(SAMPLE_UUID);
      expect(callAt(2).headers.has('Idempotency-Key')).toBe(false);
    } finally {
      randomUUID.mockRestore();
    }
  });
});
