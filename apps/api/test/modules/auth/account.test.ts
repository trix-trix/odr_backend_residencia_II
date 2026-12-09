import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { Account, toAccountResponse } from '../../../src/modules/auth/account';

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
    sessionGeneration: 0,
  };

  it('accepts a session written before the CPF was dropped, and drops the CPF', () => {
    const parsed = Account.parse({ ...staff, cpf: '52998224725' });
    expect(parsed).toStrictEqual(staff);
  });

  it('reads a session written before staff had passwords as generation 0', () => {
    const older: Partial<typeof staff> = { ...staff };
    delete older.sessionGeneration;
    expect(Account.parse(older)).toStrictEqual(staff);
  });

  it('rejects a shape it does not know, which signs the session out', () => {
    expect(Account.safeParse({ ...staff, kind: 'ROBOT' }).success).toBe(false);
    expect(Account.safeParse({ ...staff, id: 'x' }).success).toBe(false);
  });
});

describe('the account response', () => {
  const sectorId = randomUUID();
  const employee = Account.parse({
    kind: 'EMPLOYEE',
    id: randomUUID(),
    companyId: randomUUID(),
    name: 'Ana',
    roleId: randomUUID(),
    roleCode: null,
    roleName: 'Gestora',
    scope: 'SECTOR',
    sectorId,
    permissions: ['SECTOR_MANAGE'],
  });

  it('carries the sector of an employee who has one', () => {
    expect(toAccountResponse(employee).sectorId).toBe(sectorId);
  });

  it('carries a null sector for an employee without one', () => {
    expect(toAccountResponse({ ...employee, sectorId: null } as Account).sectorId).toBeNull();
  });

  it('carries a null sector for a consumer', () => {
    const consumer = Account.parse({
      kind: 'CONSUMER',
      id: randomUUID(),
      companyId: randomUUID(),
      name: null,
      email: null,
      anonymous: true,
    });

    expect(toAccountResponse(consumer).sectorId).toBeNull();
  });
});
