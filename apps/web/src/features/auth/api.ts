import {
  AccountResponse,
  AnonymousRegistrationResponse,
  AuthSessionResponse,
  type KeyLoginRequest,
  type LoginRequest,
  type PasswordResetConfirmRequest,
  type PasswordResetRequest,
  type RegisterRequest,
  type SimulatedStaffLoginRequest,
  type UpgradeAnonymousRequest,
} from '@residencia/contracts';

import { apiRequest, resetCsrfToken } from '@/lib/api/client';

export function fetchSession(): Promise<AuthSessionResponse> {
  return apiRequest({ path: '/api/auth/session', schema: AuthSessionResponse });
}

export function fetchMe(): Promise<AccountResponse> {
  return apiRequest({ path: '/api/auth/me', schema: AccountResponse });
}

/** Creates a consumer without signing them in, so the CSRF token stays valid. */
export function register(body: RegisterRequest): Promise<AccountResponse> {
  return apiRequest({ path: '/api/auth/register', method: 'POST', body, schema: AccountResponse });
}

export async function registerAnonymous(): Promise<AnonymousRegistrationResponse> {
  const registration = await apiRequest({
    path: '/api/auth/anonymous',
    method: 'POST',
    schema: AnonymousRegistrationResponse,
  });
  // Signing in rotates the session and discards the CSRF secret with it.
  resetCsrfToken();
  return registration;
}

export async function login(body: LoginRequest): Promise<AccountResponse> {
  const account = await apiRequest({
    path: '/api/auth/login',
    method: 'POST',
    body,
    schema: AccountResponse,
  });
  // Signing in rotates the session and discards the CSRF secret with it.
  resetCsrfToken();
  return account;
}

export async function loginWithKey(body: KeyLoginRequest): Promise<AccountResponse> {
  const account = await apiRequest({
    path: '/api/auth/key',
    method: 'POST',
    body,
    schema: AccountResponse,
  });
  // Signing in rotates the session and discards the CSRF secret with it.
  resetCsrfToken();
  return account;
}

export async function upgradeAnonymousAccount(
  body: UpgradeAnonymousRequest,
): Promise<AccountResponse> {
  const account = await apiRequest({
    path: '/api/auth/upgrade',
    method: 'POST',
    body,
    schema: AccountResponse,
  });
  // Upgrading rotates the session and discards the CSRF secret with it.
  resetCsrfToken();
  return account;
}

/** Development only: the API offers it when the session reports `staffSignIn: 'SIMULATED'`. */
export async function simulatedStaffLogin(
  body: SimulatedStaffLoginRequest,
): Promise<AccountResponse> {
  const account = await apiRequest({
    path: '/api/auth/simulated-staff-login',
    method: 'POST',
    body,
    schema: AccountResponse,
  });
  // Signing in rotates the session and discards the CSRF secret with it.
  resetCsrfToken();
  return account;
}

/** Asks for a reset link. The API answers the same whether or not the e-mail has an account. */
export async function requestPasswordReset(body: PasswordResetRequest): Promise<void> {
  await apiRequest({ path: '/api/auth/password-reset/request', method: 'POST', body });
}

/** Sets a new password from the link's token; every session of the account ends. */
export async function confirmPasswordReset(body: PasswordResetConfirmRequest): Promise<void> {
  await apiRequest({ path: '/api/auth/password-reset/confirm', method: 'POST', body });
}

export async function logout(): Promise<void> {
  await apiRequest({ path: '/api/auth/logout', method: 'POST' });
  // Signing out rotates the session and discards the CSRF secret with it.
  resetCsrfToken();
}
