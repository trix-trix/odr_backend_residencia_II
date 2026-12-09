import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AccountResponse,
  AuthSessionResponse,
  AnonymousRegistrationResponse,
} from '@residencia/contracts';

import { apiRequest, resetCsrfToken } from '@/lib/api/client';

import {
  fetchMe,
  fetchSession,
  login,
  loginWithKey,
  logout,
  register,
  registerAnonymous,
  staffLogin,
  changePassword,
  upgradeAnonymousAccount,
} from './api';

vi.mock('@/lib/api/client', () => ({
  apiRequest: vi.fn(),
  resetCsrfToken: vi.fn(),
}));

const apiRequestMock = vi.mocked(apiRequest);
const resetCsrfTokenMock = vi.mocked(resetCsrfToken);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('auth api', () => {
  it('fetchSession reads the session with its schema', async () => {
    await fetchSession();

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/auth/session',
        schema: AuthSessionResponse,
      }),
    );
  });

  it('fetchMe reads the caller with its schema', async () => {
    await fetchMe();

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/auth/me', schema: AccountResponse }),
    );
  });

  it('login posts the credentials and resets the CSRF token', async () => {
    const body = { email: 'ana@example.com', password: 'correct horse battery' };

    await login(body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/auth/login',
        method: 'POST',
        body,
        schema: AccountResponse,
      }),
    );
    expect(resetCsrfTokenMock).toHaveBeenCalledTimes(1);
  });

  it('login leaves the CSRF token alone and propagates the error when the request fails', async () => {
    const failure = new Error('invalid credentials');
    apiRequestMock.mockRejectedValueOnce(failure);

    await expect(login({ email: 'ana@example.com', password: 'wrong password here' })).rejects.toBe(
      failure,
    );
    expect(resetCsrfTokenMock).not.toHaveBeenCalled();
  });

  it('registerAnonymous posts without a body and resets the CSRF token', async () => {
    await registerAnonymous();

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/auth/anonymous',
        method: 'POST',
        schema: AnonymousRegistrationResponse,
      }),
    );
    expect(apiRequestMock.mock.calls[0]?.[0]).not.toHaveProperty('body');
    expect(resetCsrfTokenMock).toHaveBeenCalledTimes(1);
  });

  it('loginWithKey posts the key and resets the CSRF token', async () => {
    await loginWithKey({ key: 'selector.verifier' });

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/auth/key',
        method: 'POST',
        body: { key: 'selector.verifier' },
        schema: AccountResponse,
      }),
    );
    expect(resetCsrfTokenMock).toHaveBeenCalledTimes(1);
  });

  it('upgradeAnonymousAccount posts credentials and resets the CSRF token', async () => {
    const body = { name: 'Ana', email: 'ana@example.com', password: 'correct horse battery' };

    await upgradeAnonymousAccount(body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/auth/upgrade',
        method: 'POST',
        body,
        schema: AccountResponse,
      }),
    );
    expect(resetCsrfTokenMock).toHaveBeenCalledTimes(1);
  });

  it('upgradeAnonymousAccount leaves the CSRF token alone when the request fails', async () => {
    const failure = new Error('email already exists');
    apiRequestMock.mockRejectedValueOnce(failure);

    await expect(
      upgradeAnonymousAccount({
        name: 'Ana',
        email: 'ana@example.com',
        password: 'correct horse battery',
      }),
    ).rejects.toBe(failure);
    expect(resetCsrfTokenMock).not.toHaveBeenCalled();
  });

  it('logout posts without a body and resets the CSRF token', async () => {
    await logout();

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/auth/logout', method: 'POST' }),
    );
    expect(resetCsrfTokenMock).toHaveBeenCalledTimes(1);
  });

  it('register posts the account without resetting the CSRF token', async () => {
    const body = { name: 'Ana', email: 'ana@example.com', password: 'correct horse battery' };

    await register(body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/auth/register',
        method: 'POST',
        body,
        schema: AccountResponse,
      }),
    );
    expect(resetCsrfTokenMock).not.toHaveBeenCalled();
  });

  it('staffLogin posts the CPF and password and resets the CSRF token', async () => {
    const body = { cpf: '52998224725', password: 'senha-muito-segura' };

    await staffLogin(body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/auth/staff-login',
        method: 'POST',
        body,
        schema: AccountResponse,
      }),
    );
    expect(resetCsrfTokenMock).toHaveBeenCalledTimes(1);
  });

  it('staffLogin leaves the CSRF token alone when the request fails', async () => {
    apiRequestMock.mockRejectedValueOnce(new Error('unauthorized'));

    await expect(staffLogin({ cpf: '52998224725', password: 'x' })).rejects.toThrow('unauthorized');
    expect(resetCsrfTokenMock).not.toHaveBeenCalled();
  });

  it('changePassword posts both passwords and resets the CSRF token of the re-issued session', async () => {
    const body = { currentPassword: 'senha-antiga-longa', newPassword: 'senha-nova-longa' };

    await changePassword(body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/auth/password', method: 'POST', body }),
    );
    expect(resetCsrfTokenMock).toHaveBeenCalledTimes(1);
  });
});
