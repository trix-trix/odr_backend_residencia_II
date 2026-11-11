import { z } from 'zod';

/**
 * The header every request but a few carries its company's slug in. Gov.br login
 * starts from a browser navigation, which cannot set headers, and takes
 * `?company=<slug>` instead.
 */
export const COMPANY_HEADER_NAME = 'X-Company';

/** Lowercase letters, digits and inner hyphens, 3 to 40 characters. */
export const COMPANY_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

// Slugs that would read as part of the platform itself, or collide with a
// subdomain a hosted deployment may want for its own use.
export const RESERVED_COMPANY_SLUGS: readonly string[] = [
  'admin',
  'api',
  'app',
  'assets',
  'auth',
  'health',
  'login',
  'static',
  'status',
  'support',
  'www',
];

export const CompanySlug = z
  .string()
  .regex(COMPANY_SLUG_PATTERN, 'Use 3 to 40 lowercase letters, digits or hyphens')
  .refine((slug) => !RESERVED_COMPANY_SLUGS.includes(slug), 'This address is reserved');

const digitsOf = (value: string) => value.replace(/\D/g, '');

function checkDigit(digits: string, weights: readonly number[]): number {
  const sum = weights.reduce((total, weight, index) => total + weight * Number(digits[index]), 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

/** Eleven digits whose two check digits hold; a repeated digit passes the arithmetic but is not issued. */
export function isValidCpf(value: string): boolean {
  const digits = digitsOf(value);
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) {
    return false;
  }
  const first = checkDigit(digits, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = checkDigit(digits, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return digits.endsWith(`${first}${second}`);
}

export function isValidCnpj(value: string): boolean {
  const digits = digitsOf(value);
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) {
    return false;
  }
  const first = checkDigit(digits, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = checkDigit(digits, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return digits.endsWith(`${first}${second}`);
}

/** Accepts formatted input and yields the digits only. */
export const Cpf = z
  .string()
  .trim()
  .max(14)
  .transform(digitsOf)
  .refine(isValidCpf, 'Not a valid CPF');

export const CpfOrCnpj = z
  .string()
  .trim()
  .max(18)
  .transform(digitsOf)
  .refine((digits) => isValidCpf(digits) || isValidCnpj(digits), 'Not a valid CPF or CNPJ');

/**
 * Public self-signup. Creates the company, its three seeded roles and its first
 * administrator, who then signs in through Gov.br.
 */
export const CompanySignupRequest = z.object({
  slug: CompanySlug,
  legalName: z.string().trim().min(1).max(200),
  tradeName: z.string().trim().min(1).max(200),
  cpfCnpj: CpfOrCnpj,
  admin: z.object({
    name: z.string().trim().min(1).max(120),
    cpf: Cpf,
  }),
});
export type CompanySignupRequest = z.infer<typeof CompanySignupRequest>;

export const CompanyResponse = z.object({
  id: z.uuid(),
  slug: z.string(),
  legalName: z.string(),
  tradeName: z.string(),
  cpfCnpj: z.string(),
  enabled: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type CompanyResponse = z.infer<typeof CompanyResponse>;
