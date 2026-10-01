import { randomInt } from 'node:crypto';

/** Crockford-style: no I, L, O or U, and no 0 or 1, which are mistranscribed for them. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const SEPARATOR = '-';
const GROUPS = 3;
const GROUP_LENGTH = 4;
const WELL_FORMED = new RegExp(
  `^[${ALPHABET}]{${GROUP_LENGTH}}(${SEPARATOR}[${ALPHABET}]{${GROUP_LENGTH}}){${GROUPS - 1}}$`,
);

/**
 * The código de acompanhamento a consumer is given when they file a chamado.
 *
 * An identifier, not a credential. It is stored in the clear and meant to be
 * read aloud, written down and typed back in, so it carries far less entropy
 * than an access key and is not hashed. Anyone holding it can name a chamado;
 * that must not be enough to read one, and what the anonymous lookup pairs it
 * with is still an open decision.
 */
export const TrackingCode = {
  /** Mints a code in the form `XXXX-XXXX-XXXX`. */
  generate(): string {
    const groups: string[] = [];
    for (let group = 0; group < GROUPS; group++) {
      let characters = '';
      for (let index = 0; index < GROUP_LENGTH; index++) {
        characters += ALPHABET.charAt(randomInt(ALPHABET.length));
      }
      groups.push(characters);
    }
    return groups.join(SEPARATOR);
  },

  /** Whether a presented string has the shape this mints. */
  isWellFormed(presented: string | null | undefined): boolean {
    return typeof presented === 'string' && WELL_FORMED.test(presented);
  },
};
