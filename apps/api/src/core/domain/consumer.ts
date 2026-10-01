import type { Permission } from '@residencia/contracts';

import type { Consumer } from '../../db/schema';
import type { AccessKey } from './access-key';

/**
 * Fixed capabilities of every consumer, identified or not.
 *
 * Consumers deliberately reference no role, so no administrator edit to the
 * role table can ever grant one a staff capability.
 */
export const CONSUMER_PERMISSIONS: readonly Permission[] = [
  'TICKET_SUBMIT',
  'TICKET_VIEW_OWN',
  'TICKET_REPLY',
  'SURVEY_RESPOND',
];

type Identity = Pick<Consumer, 'name' | 'email' | 'cpf'>;
type Credentials = Pick<Consumer, 'email' | 'passwordHash' | 'keySelector' | 'keyVerifierHash'>;

/** Whether this consumer carries no identifying detail at all. */
export function isAnonymous(consumer: Identity): boolean {
  return consumer.email === null && consumer.cpf === null && consumer.name === null;
}

export function hasPasswordCredential(consumer: Credentials): boolean {
  return consumer.email !== null && consumer.passwordHash !== null;
}

export function hasKeyCredential(consumer: Credentials): boolean {
  return consumer.keySelector !== null && consumer.keyVerifierHash !== null;
}

/** The columns that store a freshly minted key; only the verifier's hash is kept. */
export function accessKeyColumns(
  key: AccessKey,
): Pick<Consumer, 'keySelector' | 'keyVerifierHash'> {
  return { keySelector: key.selector, keyVerifierHash: key.verifierHash };
}

/** Whether a presented key matches the stored one; both halves must agree. */
export function matchesAccessKey(consumer: Credentials, presented: AccessKey): boolean {
  return (
    hasKeyCredential(consumer) &&
    consumer.keySelector === presented.selector &&
    presented.matches(consumer.keyVerifierHash)
  );
}

/** Emails are compared trimmed and lowercased; the database enforces the stored form. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
