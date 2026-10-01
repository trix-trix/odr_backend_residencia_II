import type { Role } from '../../../src/db/schema';
import { Permission } from '@residencia/contracts';
import { describe, expect, it } from 'vitest';

import { scopeIncludes } from '../../../src/core/domain/access-scope';
import { CONSUMER_PERMISSIONS } from '../../../src/core/domain/consumer';
import {
  ALL_PERMISSIONS,
  PERMISSION_BITS,
  flag,
  fromMask,
  maskContains,
  toMask,
  unknownBits,
} from '../../../src/core/domain/permission';
import {
  SEEDED_ROLES,
  grant,
  isCustomRole,
  isStaffRole,
  matchesSeededDefaults,
  revoke,
  roleHasPermission,
  rolePermissions,
  seededMask,
} from '../../../src/core/domain/role';

describe('permission model', () => {
  /**
   * Bit positions are persisted in role.permission_mask, so moving one silently
   * regrants stored permissions as something else. This pins them: adding a
   * permission means adding a line here, never editing one.
   */
  it('pins every permission bit', () => {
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
    });
    // Every name clients see has a bit, and nothing else does.
    expect(Object.keys(PERMISSION_BITS).sort()).toStrictEqual([...Permission.options].sort());
  });

  it('keeps bits unique and inside a signed 64-bit column', () => {
    let assigned = 0n;
    for (const permission of ALL_PERMISSIONS) {
      expect(PERMISSION_BITS[permission]).toBeGreaterThanOrEqual(0);
      expect(PERMISSION_BITS[permission]).toBeLessThanOrEqual(62);
      expect(assigned & flag(permission)).toBe(0n);
      assigned |= flag(permission);
    }
  });

  it('round-trips a mask through every permission', () => {
    expect(fromMask(toMask(ALL_PERMISSIONS))).toStrictEqual([...ALL_PERMISSIONS]);
    expect(fromMask(0n)).toStrictEqual([]);

    const mask = toMask(['TICKET_RESPOND', 'STAFF_MANAGE']);
    expect(maskContains(mask, 'TICKET_RESPOND')).toBe(true);
    expect(maskContains(mask, 'STAFF_MANAGE')).toBe(true);
    expect(maskContains(mask, 'TICKET_ASSIGN')).toBe(false);
  });

  it('ignores unknown bits rather than failing', () => {
    // A row written by a build that knows more permissions than this one.
    const future = toMask(['TICKET_RESPOND']) | (1n << 62n);

    expect(fromMask(future)).toStrictEqual(['TICKET_RESPOND']);
    expect(unknownBits(future)).toBe(1n << 62n);
  });

  it('seeds the agreed cargos', () => {
    expect(SEEDED_ROLES.MEDIATOR.scope).toBe('SECTOR');
    expect(SEEDED_ROLES.MANAGER.scope).toBe('SECTOR');
    expect(SEEDED_ROLES.ADMIN.scope).toBe('INSTALLATION');

    // The gerente is the mediator plus staff access control.
    const manager = SEEDED_ROLES.MANAGER.permissions;
    expect(manager).toEqual(expect.arrayContaining([...SEEDED_ROLES.MEDIATOR.permissions]));
    expect(manager).toEqual(expect.arrayContaining(['STAFF_MANAGE', 'STAFF_PERMISSIONS']));
    expect(manager).not.toContain('INSTALLATION_CONFIGURE');

    // Mediators work cases but do not administer staff.
    const mediator = SEEDED_ROLES.MEDIATOR.permissions;
    expect(mediator).toEqual(expect.arrayContaining(['MEDIATION_CONDUCT', 'TICKET_RESPOND']));
    expect(mediator).not.toContain('STAFF_MANAGE');
    expect(mediator).not.toContain('TICKET_ASSIGN');

    expect(SEEDED_ROLES.ADMIN.permissions).toStrictEqual([...ALL_PERMISSIONS]);
  });

  /** The values the role seed migration writes; a drift would quietly misgrant. */
  it('matches the masks the seed migration writes', () => {
    expect(seededMask('MEDIATOR')).toBe(3_920n);
    expect(seededMask('MANAGER')).toBe(819_184n);
    expect(seededMask('ADMIN')).toBe((1n << 20n) - 1n);
  });

  /** Consumers reference no role, so no administrator edit can reach them. */
  it('fixes consumer capabilities in code, holding nothing staff-only', () => {
    expect([...CONSUMER_PERMISSIONS].sort()).toStrictEqual([
      'SURVEY_RESPOND',
      'TICKET_REPLY',
      'TICKET_SUBMIT',
      'TICKET_VIEW_OWN',
    ]);
    for (const staffOnly of [
      'TICKET_VIEW_ALL',
      'STAFF_MANAGE',
      'INSTALLATION_CONFIGURE',
      'MEDIATION_CONDUCT',
    ] as const) {
      expect(CONSUMER_PERMISSIONS).not.toContain(staffOnly);
    }
  });

  it('lets a role carry and edit its own permissions', () => {
    const mediator = seeded('MEDIATOR');

    expect(isStaffRole(mediator)).toBe(true);
    expect(isCustomRole(mediator)).toBe(false);
    expect(matchesSeededDefaults(mediator)).toBe(true);
    expect(roleHasPermission(mediator, 'MEDIATION_CONDUCT')).toBe(true);
    expect(roleHasPermission(mediator, 'TICKET_ASSIGN')).toBe(false);

    // Moving a capability between cargos is a row edit, not a migration.
    grant(mediator, 'TICKET_ASSIGN');
    expect(roleHasPermission(mediator, 'TICKET_ASSIGN')).toBe(true);
    expect(matchesSeededDefaults(mediator)).toBe(false);

    revoke(mediator, 'TICKET_ASSIGN');
    expect(matchesSeededDefaults(mediator)).toBe(true);

    // Revoking something already absent is a no-op rather than a flip.
    revoke(mediator, 'TICKET_ASSIGN');
    expect(matchesSeededDefaults(mediator)).toBe(true);
  });

  it('gives installation-defined roles no code', () => {
    const custom = {
      code: null,
      scope: 'FILIAL',
      permissionMask: toMask(['TICKET_VIEW_ALL', 'REPORT_EXPORT']),
    } as const;

    expect(isCustomRole(custom)).toBe(true);
    expect(isStaffRole(custom)).toBe(true);
    expect(matchesSeededDefaults(custom)).toBe(false);
    expect(rolePermissions(custom)).toStrictEqual(['TICKET_VIEW_ALL', 'REPORT_EXPORT']);
  });

  it('orders scopes from narrowest to widest', () => {
    expect(scopeIncludes('INSTALLATION', 'SECTOR')).toBe(true);
    expect(scopeIncludes('SECTOR', 'SELF')).toBe(true);
    expect(scopeIncludes('SECTOR', 'INSTALLATION')).toBe(false);
    expect(scopeIncludes('SELF', 'SELF')).toBe(true);
  });
});

function seeded(
  code: 'MEDIATOR' | 'MANAGER' | 'ADMIN',
): Pick<Role, 'code' | 'scope' | 'permissionMask'> {
  return { code, scope: SEEDED_ROLES[code].scope, permissionMask: seededMask(code) };
}
