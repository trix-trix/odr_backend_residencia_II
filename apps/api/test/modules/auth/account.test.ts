import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { Account } from '../../../src/modules/auth/account';

describe('the session principal', () => {
  const staff = {
    kind: 'EMPLOYEE',
    id: randomUUID(),
    companyId: randomUUID(),
    name: 'Ana',
    roleId: randomUUID(),
    roleCode: null,
    roleName: 'Mediador',
    scope: 'SECTOR',
    sectorId: null,
    permissions: [],
  };

  it('accepts a session written before the CPF was dropped, and drops the CPF', () => {
    const parsed = Account.parse({ ...staff, cpf: '52998224725' });
    expect(parsed).toStrictEqual(staff);
  });

  it('rejects a shape it does not know, which signs the session out', () => {
    expect(Account.safeParse({ ...staff, kind: 'ROBOT' }).success).toBe(false);
    expect(Account.safeParse({ ...staff, id: 'x' }).success).toBe(false);
  });
});
