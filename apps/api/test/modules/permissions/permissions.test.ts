import { Permission } from '@residencia/contracts';
import { describe, expect, it } from 'vitest';

import {
  ALL_PERMISSIONS,
  CONSUMER_PERMISSIONS,
  PERMISSION_BITS,
  SEEDED_ROLES,
  fromMask,
  scopeIncludes,
  seededMask,
  toMask,
  unknownBits,
} from '../../../src/modules/permissions/permissions';

describe('permissions', () => {
  // The bits are persisted. Adding a permission means adding a line here, never editing one.
  it('pins every bit', () => {
    expect(PERMISSION_BITS).toStrictEqual({
      TICKET_SUBMIT: 0,
      TICKET_VIEW_OWN: 1,
      TICKET_REPLY: 2,
      SURVEY_RESPOND: 3,
      TICKET_VIEW_ASSIGNED: 4,
      TICKET_VIEW_ALL: 5,
      TICKET_RESPOND: 6,
      TICKET_ASSIGN: 7,
      TICKET_PRIORITIZE: 8,
      TICKET_CLOSE: 9,
      MEDIATION_CONDUCT: 10,
      MEDIATION_FORMALIZE: 11,
      STAFF_VIEW: 12,
      STAFF_MANAGE: 13,
      STAFF_PERMISSIONS: 14,
      SECTOR_MANAGE: 15,
      CATEGORY_MANAGE: 16,
      INSTALLATION_CONFIGURE: 17,
      REPORT_VIEW: 18,
      REPORT_EXPORT: 19,
      DENUNCIATION_VIEW: 20,
      CLIMATE_SURVEY_MANAGE: 21,
    });
    expect(Object.keys(PERMISSION_BITS).sort()).toStrictEqual([...Permission.options].sort());
  });

  it('round-trips masks and ignores bits it does not know', () => {
    expect(fromMask(toMask(ALL_PERMISSIONS))).toStrictEqual([...ALL_PERMISSIONS]);
    expect(fromMask(0n)).toStrictEqual([]);

    const future = toMask(['TICKET_RESPOND']) | (1n << 62n);
    expect(fromMask(future)).toStrictEqual(['TICKET_RESPOND']);
    expect(unknownBits(future)).toBe(1n << 62n);
  });

  it('seeds the agreed cargos', () => {
    expect(SEEDED_ROLES.MEDIATOR.scope).toBe('SECTOR');
    expect(SEEDED_ROLES.MANAGER.scope).toBe('SECTOR');
    expect(SEEDED_ROLES.ADMIN.scope).toBe('INSTALLATION');

    // The gerente is the mediator plus staff access control.
    expect(SEEDED_ROLES.MANAGER.permissions).toEqual(
      expect.arrayContaining([
        ...SEEDED_ROLES.MEDIATOR.permissions,
        'STAFF_MANAGE',
        'STAFF_PERMISSIONS',
      ]),
    );
    expect(SEEDED_ROLES.MANAGER.permissions).not.toContain('INSTALLATION_CONFIGURE');
    expect(SEEDED_ROLES.MEDIATOR.permissions).not.toContain('STAFF_MANAGE');
    expect(SEEDED_ROLES.MEDIATOR.permissions).not.toContain('TICKET_ASSIGN');
    expect(SEEDED_ROLES.ADMIN.permissions).toStrictEqual([...ALL_PERMISSIONS]);
    // Climate results are company-wide: only the administrator holds them out of the box.
    expect(SEEDED_ROLES.ADMIN.permissions).toContain('CLIMATE_SURVEY_MANAGE');
    expect(SEEDED_ROLES.MANAGER.permissions).not.toContain('CLIMATE_SURVEY_MANAGE');
    expect(SEEDED_ROLES.MEDIATOR.permissions).not.toContain('CLIMATE_SURVEY_MANAGE');
  });

  it('matches the masks the seed migration writes', () => {
    expect(seededMask('MEDIATOR')).toBe(3_920n);
    expect(seededMask('MANAGER')).toBe(819_184n);
    expect(seededMask('ADMIN')).toBe((1n << 22n) - 1n);
  });

  it('gives consumers nothing staff-only', () => {
    expect([...CONSUMER_PERMISSIONS].sort()).toStrictEqual([
      'SURVEY_RESPOND',
      'TICKET_REPLY',
      'TICKET_SUBMIT',
      'TICKET_VIEW_OWN',
    ]);
  });

  it('orders scopes from narrowest to widest', () => {
    expect(scopeIncludes('INSTALLATION', 'SECTOR')).toBe(true);
    expect(scopeIncludes('SECTOR', 'SELF')).toBe(true);
    expect(scopeIncludes('SECTOR', 'INSTALLATION')).toBe(false);
  });
});
