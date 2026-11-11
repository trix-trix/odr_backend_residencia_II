import { randomInt } from 'node:crypto';

// The código de acompanhamento: XXXX-XXXX-XXXX, read aloud and typed back, so
// no I, L, O, U, 0 or 1. An identifier, not a credential.

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const SHAPE = new RegExp(`^[${ALPHABET}]{4}(-[${ALPHABET}]{4}){2}$`);

const group = () =>
  Array.from({ length: 4 }, () => ALPHABET.charAt(randomInt(ALPHABET.length))).join('');

export const generateTrackingCode = () => [group(), group(), group()].join('-');

export const isTrackingCode = (value: string | null | undefined) =>
  typeof value === 'string' && SHAPE.test(value);
