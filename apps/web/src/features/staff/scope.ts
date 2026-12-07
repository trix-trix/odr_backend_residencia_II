import type { AccountResponse } from '@residencia/contracts';

import { hasPermission } from '@/lib/permissions';

export function canUseWideQueue(account: AccountResponse): boolean {
  return (
    account.kind === 'EMPLOYEE' &&
    account.scope !== 'SELF' &&
    hasPermission(account, 'TICKET_VIEW_ALL')
  );
}

export function staffQueueScopeLabel(account: AccountResponse): string {
  if (!canUseWideQueue(account)) return 'Atendimentos atribuídos a você';
  if (account.scope === 'INSTALLATION') return 'Chamados autorizados da empresa';
  return hasPermission(account, 'TICKET_VIEW_ASSIGNED')
    ? 'Chamados autorizados do setor e atribuídos a você'
    : 'Chamados autorizados do setor';
}
