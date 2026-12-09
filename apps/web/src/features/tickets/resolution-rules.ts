import type { AccountResponse, MediationResponse } from '@residencia/contracts';

import { hasPermission } from '@/lib/permissions';

/** A mediation the API's resolve guard still counts as under way (ACTIVE_MEDIATION). */
const OPEN_MEDIATION: readonly MediationResponse['status'][] = [
  'FORWARDED',
  'IN_PROGRESS',
  'AGREEMENT_PENDING',
];

export function hasOpenMediation(mediations: readonly MediationResponse[]): boolean {
  return mediations.some((item) => OPEN_MEDIATION.includes(item.status));
}

/** Whether the account has anything to do in the Resolução tab. */
export function canActOnResolution(account: AccountResponse): boolean {
  return hasPermission(account, 'TICKET_RESPOND') || hasPermission(account, 'TICKET_CLOSE');
}
