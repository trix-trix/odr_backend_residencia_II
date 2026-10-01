import { randomUUID } from 'node:crypto';

import type { RoleCode } from '@residencia/contracts';
import { describe, expect, it } from 'vitest';

import type { Actor } from '../../../src/core/domain/actor';
import { CONSUMER_PERMISSIONS } from '../../../src/core/domain/consumer';
import { SEEDED_ROLES } from '../../../src/core/domain/role';
import { canReadTicket } from '../../../src/core/services/ticket-access-policy';

const sector = randomUUID();
const otherSector = randomUUID();

function consumer(): Actor {
  return {
    kind: 'CONSUMER',
    id: randomUUID(),
    scope: 'SELF',
    permissions: new Set(CONSUMER_PERMISSIONS),
    sectorId: null,
  };
}

function staff(code: RoleCode, sectorId: string | null): Actor {
  return {
    kind: 'EMPLOYEE',
    id: randomUUID(),
    scope: SEEDED_ROLES[code].scope,
    permissions: new Set(SEEDED_ROLES[code].permissions),
    sectorId,
  };
}

function ticket(consumerId: string, sectorId: string | null, assigneeId: string | null) {
  return { consumerId, sectorId, assigneeId };
}

describe('canReadTicket', () => {
  it('lets a consumer read only what they filed', () => {
    const owner = consumer();
    const filed = ticket(owner.id, sector, null);

    expect(canReadTicket(owner, filed)).toBe(true);
    expect(canReadTicket(consumer(), filed)).toBe(false);
  });

  it('lets a mediator read what they are assigned and nothing else in their sector', () => {
    const mediator = staff('MEDIATOR', sector);

    expect(canReadTicket(mediator, ticket(randomUUID(), sector, mediator.id))).toBe(true);
    expect(canReadTicket(mediator, ticket(randomUUID(), sector, null))).toBe(false);
  });

  it('lets a manager read their own sector only', () => {
    const manager = staff('MANAGER', sector);

    expect(canReadTicket(manager, ticket(randomUUID(), sector, null))).toBe(true);
    expect(canReadTicket(manager, ticket(randomUUID(), otherSector, null))).toBe(false);
    // Still in triage: no sector yet, so sector scope does not reach it.
    expect(canReadTicket(manager, ticket(randomUUID(), null, null))).toBe(false);
  });

  it('lets an administrator read everything', () => {
    const admin = staff('ADMIN', null);

    expect(canReadTicket(admin, ticket(randomUUID(), otherSector, null))).toBe(true);
    expect(canReadTicket(admin, ticket(randomUUID(), null, null))).toBe(true);
  });

  it('grants nothing to an employee whose id happens to match the consumer', () => {
    const shared = randomUUID();
    const employee: Actor = { ...staff('MEDIATOR', sector), id: shared };

    expect(canReadTicket(employee, ticket(shared, otherSector, null))).toBe(false);
  });

  it('never treats the system as a caller', () => {
    const system: Actor = {
      kind: 'SYSTEM',
      id: randomUUID(),
      scope: 'INSTALLATION',
      permissions: new Set(),
      sectorId: null,
    };

    expect(canReadTicket(system, ticket(randomUUID(), sector, null))).toBe(false);
  });
});
