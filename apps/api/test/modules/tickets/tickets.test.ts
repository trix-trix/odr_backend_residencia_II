import { randomUUID } from 'node:crypto';

import type { RoleCode } from '@residencia/contracts';
import { describe, expect, it } from 'vitest';

import type { Account } from '../../../src/modules/auth/account';
import { SEEDED_ROLES } from '../../../src/modules/permissions/permissions';
import { canReadTicket } from '../../../src/modules/tickets/access';
import {
  generateTrackingCode,
  isTrackingCode,
  normalizeTrackingCode,
} from '../../../src/modules/tickets/tracking-code';

const companyId = randomUUID();
const sector = randomUUID();
const otherSector = randomUUID();

const consumer = (): Account => ({
  kind: 'CONSUMER',
  id: randomUUID(),
  companyId,
  name: null,
  email: null,
  anonymous: true,
  sessionGeneration: 0,
});

const staff = (code: RoleCode, sectorId: string | null): Account => ({
  kind: 'EMPLOYEE',
  id: randomUUID(),
  companyId,
  name: 'Staff',
  roleId: randomUUID(),
  roleCode: code,
  roleName: code,
  scope: SEEDED_ROLES[code].scope,
  sectorId,
  permissions: [...SEEDED_ROLES[code].permissions],
  sessionGeneration: 0,
});

const ticket = (
  consumerId: string,
  sectorId: string | null,
  assigneeId: string | null = null,
  type: 'RECLAMACAO' | 'DENUNCIA' = 'RECLAMACAO',
) => ({
  type,
  consumerId,
  sectorId,
  assigneeId,
});

describe('canReadTicket', () => {
  it('lets a consumer read only what they filed', () => {
    const owner = consumer();
    expect(canReadTicket(owner, ticket(owner.id, sector))).toBe(true);
    expect(canReadTicket(consumer(), ticket(owner.id, sector))).toBe(false);
  });

  it('lets a mediator read what they are assigned and nothing else in their sector', () => {
    const mediator = staff('MEDIATOR', sector);
    expect(canReadTicket(mediator, ticket(randomUUID(), sector, mediator.id))).toBe(true);
    expect(canReadTicket(mediator, ticket(randomUUID(), sector))).toBe(false);
  });

  it('lets a manager read their own sector, and not a chamado still in triage', () => {
    const manager = staff('MANAGER', sector);
    expect(canReadTicket(manager, ticket(randomUUID(), sector))).toBe(true);
    expect(canReadTicket(manager, ticket(randomUUID(), otherSector))).toBe(false);
    expect(canReadTicket(manager, ticket(randomUUID(), null))).toBe(false);
  });

  it('lets an administrator read everything', () => {
    const admin = staff('ADMIN', null);
    expect(canReadTicket(admin, ticket(randomUUID(), otherSector))).toBe(true);
    expect(canReadTicket(admin, ticket(randomUUID(), null))).toBe(true);
  });

  it('grants nothing to an employee whose id happens to equal the consumer’s', () => {
    const employee = staff('MEDIATOR', sector);
    expect(canReadTicket(employee, ticket(employee.id, otherSector))).toBe(false);
  });

  it('hides DENUNCIA tickets from staff without DENUNCIATION_VIEW unless assigned', () => {
    const owner = consumer();
    const manager = staff('MANAGER', sector);
    const admin = staff('ADMIN', null);
    const mediator = staff('MEDIATOR', sector);
    const denunciation = ticket(owner.id, sector, null, 'DENUNCIA');
    const assignedDenunciation = ticket(owner.id, sector, mediator.id, 'DENUNCIA');

    expect(canReadTicket(owner, denunciation)).toBe(true);
    expect(canReadTicket(manager, denunciation)).toBe(false);
    expect(canReadTicket(admin, denunciation)).toBe(true);
    expect(canReadTicket(mediator, denunciation)).toBe(false);
    expect(canReadTicket(mediator, assignedDenunciation)).toBe(true);
  });
});

describe('tracking codes', () => {
  it('are grouped and avoid characters that are misread for each other', () => {
    for (let attempt = 0; attempt < 500; attempt++) {
      const code = generateTrackingCode();
      expect(code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
      expect(code).not.toMatch(/[ILOU01]/);
    }
  });

  it('do not repeat across a reasonable number of tickets', () => {
    const codes = new Set(Array.from({ length: 2_000 }, generateTrackingCode));
    expect(codes.size).toBe(2_000);
  });

  it('accept only their own shape', () => {
    expect(isTrackingCode(generateTrackingCode())).toBe(true);
    for (const value of [
      null,
      '',
      'ABCD-EFGH',
      'ABCD-EFGH-JKMN-PQRS',
      'abcd-efgh-jkmn',
      'ABC0-EFGH-JKMN',
    ]) {
      expect(isTrackingCode(value)).toBe(false);
    }
  });

  it('normalizes trimmed, lowercase, spaced, or compact codes and rejects invalid characters', () => {
    const code = generateTrackingCode();
    const compact = code.replaceAll('-', '');
    expect(normalizeTrackingCode(code)).toBe(code);
    expect(normalizeTrackingCode(`  ${code.toLowerCase()}  `)).toBe(code);
    expect(normalizeTrackingCode(compact.toLowerCase())).toBe(code);
    expect(
      normalizeTrackingCode(`${compact.slice(0, 4)} ${compact.slice(4, 8)} ${compact.slice(8)}`),
    ).toBe(code);

    for (const invalid of [
      null,
      undefined,
      '',
      '   ',
      `-${compact}`,
      `${compact}-`,
      compact.slice(0, 11),
      `${compact}2`,
      `${compact.slice(0, 11)}0`,
      `${compact.slice(0, 11)}I`,
      `${compact.slice(0, 4)}.${compact.slice(4, 8)}.${compact.slice(8)}`,
    ]) {
      expect(normalizeTrackingCode(invalid)).toBeNull();
    }
  });
});
