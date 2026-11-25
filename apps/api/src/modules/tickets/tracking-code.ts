import { randomInt } from 'node:crypto';

// The código de acompanhamento: XXXX-XXXX-XXXX, read aloud and typed back, so
// no I, L, O, U, 0 or 1. Also used as the single return code for an anonymous
// consumer's one ticket (hashed in consumer.key_selector / key_verifier_hash).

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const SHAPE = new RegExp(`^[${ALPHABET}]{4}(-[${ALPHABET}]{4}){2}$`);

const group = () =>
  Array.from({ length: 4 }, () => ALPHABET.charAt(randomInt(ALPHABET.length))).join('');

export const generateTrackingCode = () => [group(), group(), group()].join('-');

export const isTrackingCode = (value: string | null | undefined) =>
  typeof value === 'string' && SHAPE.test(value);

/**
 * Normalizes a human-typed tracking/access code to canonical `XXXX-XXXX-XXXX`, ignoring
 * spaces and hyphens placed between alphanumeric characters and accepting lowercase. Returns null
 * when the normalized code does not match the tracking-code alphabet and length.
 */
export function normalizeTrackingCode(value: string | null | undefined): string | null {
  const trimmed = value?.trim().toUpperCase();
  if (!trimmed) {
    return null;
  }
  const compact = trimmed.replace(/(?<=[A-Z0-9])[\s-]+(?=[A-Z0-9])/g, '');
  if (compact.length !== 12) {
    return null;
  }
  const formatted = `${compact.slice(0, 4)}-${compact.slice(4, 8)}-${compact.slice(8, 12)}`;
  return SHAPE.test(formatted) ? formatted : null;
}
