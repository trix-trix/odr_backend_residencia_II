import type { AccountResponse, Permission } from '@residencia/contracts';
import { describe, expect, it } from 'vitest';

import { conversationReadOnlyReason } from './can-write';

const ME = '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32';
const SOMEONE = '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43';

function account(kind: AccountResponse['kind'], permissions: Permission[]): AccountResponse {
  return {
    id: ME,
    name: 'Pessoa',
    email: null,
    kind,
    anonymous: false,
    scope: 'SECTOR',
    role: null,
    permissions,
  };
}

const ticket = (assigneeId: string | null, status: 'IN_SERVICE' | 'CLOSED' = 'IN_SERVICE') => ({
  status,
  assignee: assigneeId ? { id: assigneeId, name: 'X', kind: 'EMPLOYEE' as const } : null,
});

describe('conversationReadOnlyReason', () => {
  it('lets the consumer reply on their chamado', () => {
    expect(conversationReadOnlyReason(ticket(null), account('CONSUMER', ['TICKET_REPLY']))).toBe(
      null,
    );
  });

  it('lets the assignee and a supervisor reply, and nobody else on staff', () => {
    expect(conversationReadOnlyReason(ticket(ME), account('EMPLOYEE', ['TICKET_RESPOND']))).toBe(
      null,
    );
    expect(
      conversationReadOnlyReason(
        ticket(SOMEONE),
        account('EMPLOYEE', ['TICKET_RESPOND', 'TICKET_ASSIGN']),
      ),
    ).toBe(null);
    expect(
      conversationReadOnlyReason(ticket(SOMEONE), account('EMPLOYEE', ['TICKET_RESPOND'])),
    ).toMatch(/Assuma o atendimento/);
  });

  it('lets nobody write once the chamado is closed', () => {
    expect(
      conversationReadOnlyReason(ticket(ME, 'CLOSED'), account('EMPLOYEE', ['TICKET_RESPOND'])),
    ).toBe('Este caso está encerrado.');
  });
});
