import { z } from 'zod';

import { NewPassword, PASSWORD_MAX_LENGTH } from './common';
import { Cpf } from './company';
import { AccessScope, AccountKind, Permission, RoleCode, StaffSignIn } from './enums';

/** The header every POST, PUT, PATCH and DELETE carries its CSRF token in. */
export const CSRF_HEADER_NAME = 'X-CSRF-TOKEN';

const email = z.string().trim().max(254).pipe(z.email());

/** Public registration creates an identified consumer, never staff. */
export const RegisterRequest = z.object({
  name: z.string().trim().min(1).max(120),
  email,
  password: NewPassword,
});
export type RegisterRequest = z.infer<typeof RegisterRequest>;

/** Converts an authenticated anonymous consumer into an identified email/password account. */
export const UpgradeAnonymousRequest = RegisterRequest;
export type UpgradeAnonymousRequest = z.infer<typeof UpgradeAnonymousRequest>;

export const LoginRequest = z.object({
  email,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

/**
 * Asks for a password reset link. The answer is the same whether or not an identified account
 * holds the e-mail, so it reveals nothing about who is registered.
 */
export const PasswordResetRequest = z.object({ email });
export type PasswordResetRequest = z.infer<typeof PasswordResetRequest>;

/** The token from the reset link (base64url, 43 characters) and the new password. */
export const PasswordResetConfirmRequest = z.object({
  token: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{43}$/),
  password: NewPassword,
});
export type PasswordResetConfirmRequest = z.infer<typeof PasswordResetConfirmRequest>;

/** Signs an anonymous consumer in with the key they were issued. */
export const KeyLoginRequest = z.object({
  key: z.string().trim().min(1).max(128),
});
export type KeyLoginRequest = z.infer<typeof KeyLoginRequest>;

/**
 * Staff sign in with their CPF and password, within the company the request names. Formatted CPF
 * input is accepted and reduced to its digits.
 */
export const StaffLoginRequest = z.object({
  cpf: Cpf,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});
export type StaffLoginRequest = z.infer<typeof StaffLoginRequest>;

/** A signed-in account with a password replaces it; every other session of the account ends. */
export const ChangePasswordRequest = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword: NewPassword,
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequest>;

/**
 * The cargo an employee holds. `code` is null for a role the installation
 * defined, so clients branch on `permissions`, never on the code.
 */
export const RoleSummary = z.object({
  id: z.uuid(),
  code: RoleCode.nullable(),
  name: z.string(),
  scope: AccessScope,
  permissions: z.array(Permission),
});
export type RoleSummary = z.infer<typeof RoleSummary>;

/**
 * An authenticated caller. `permissions` is always present and is what clients
 * branch on. `role` is null for consumers, who hold no role, and a consumer's
 * `name` and `email` are null while they are anonymous. `sectorId` is the sector an employee
 * belongs to, null for one without a sector and for consumers.
 */
export const AccountResponse = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  kind: AccountKind,
  anonymous: z.boolean(),
  scope: AccessScope,
  sectorId: z.uuid().nullable().optional(),
  role: RoleSummary.nullable(),
  permissions: z.array(Permission),
});
export type AccountResponse = z.infer<typeof AccountResponse>;

/**
 * Whether this request carries a signed-in account. `account` is null for a
 * visitor with no session at all, which is not the same as an anonymous
 * consumer: that one is signed in and reports `anonymous: true`. `company` is the company the
 * request resolved to; only its slug and trade name are public. `staffSignIn` says which staff
 * sign-in the installation offers.
 */
export const SessionCompany = z.object({
  slug: z.string(),
  name: z.string(),
});
export type SessionCompany = z.infer<typeof SessionCompany>;

export const AuthSessionResponse = z.object({
  authenticated: z.boolean(),
  account: AccountResponse.nullable(),
  company: SessionCompany,
  staffSignIn: StaffSignIn,
});
export type AuthSessionResponse = z.infer<typeof AuthSessionResponse>;

export const CsrfResponse = z.object({
  headerName: z.string(),
  token: z.string(),
});
export type CsrfResponse = z.infer<typeof CsrfResponse>;

/**
 * The one and only time an anonymous consumer's access key is shown. Only a
 * hash is stored, so it cannot be shown again or recovered: clients must tell
 * the consumer to keep it, because no contact detail exists to reset it.
 */
export const AnonymousRegistrationResponse = z.object({
  account: AccountResponse,
  accessKey: z.string(),
});
export type AnonymousRegistrationResponse = z.infer<typeof AnonymousRegistrationResponse>;
