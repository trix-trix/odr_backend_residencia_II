import type { AccessScope, Permission, RoleCode } from '@residencia/contracts';

import type { Role } from '../../db/schema';
import { ALL_PERMISSIONS, flag, fromMask, maskContains, ordered, toMask } from './permission';

interface SeededRole {
  readonly scope: AccessScope;
  readonly permissions: readonly Permission[];
}

const MEDIATOR: readonly Permission[] = [
  'TICKET_VIEW_ASSIGNED',
  'TICKET_RESPOND',
  'TICKET_PRIORITIZE',
  'TICKET_CLOSE',
  'MEDIATION_CONDUCT',
  'MEDIATION_FORMALIZE',
];

/**
 * The factory settings of the three seeded roles.
 *
 * Roles are rows so an installation can define its own cargos, but these three
 * are seeded because code must find them by their immutable code; provisioning
 * the first administrator needs ADMIN. Once an installation edits a role the
 * row is authoritative, and these values only describe "factory settings".
 */
export const SEEDED_ROLES: Readonly<Record<RoleCode, SeededRole>> = {
  /** The common staff member, who works and mediates cases in their sector. */
  MEDIATOR: { scope: 'SECTOR', permissions: MEDIATOR },
  /**
   * Supervises one sector: mediator case work plus staff access control in it.
   * Sector-scoped, so TICKET_VIEW_ALL and the staff permissions reach only the
   * manager's own sector.
   */
  MANAGER: {
    scope: 'SECTOR',
    permissions: ordered([
      ...MEDIATOR,
      'TICKET_VIEW_ALL',
      'TICKET_ASSIGN',
      'STAFF_VIEW',
      'STAFF_MANAGE',
      'STAFF_PERMISSIONS',
      'REPORT_VIEW',
      'REPORT_EXPORT',
    ]),
  },
  /** Installation-wide administration, including branding and configuration. */
  ADMIN: { scope: 'INSTALLATION', permissions: ALL_PERMISSIONS },
};

/** The seeded permissions as the mask stored in `role.permission_mask`. */
export function seededMask(code: RoleCode): bigint {
  return toMask(SEEDED_ROLES[code].permissions);
}

type RolePermissions = Pick<Role, 'permissionMask'>;

export function rolePermissions(role: RolePermissions): Permission[] {
  return fromMask(role.permissionMask);
}

export function roleHasPermission(role: RolePermissions, permission: Permission): boolean {
  return maskContains(role.permissionMask, permission);
}

export function grant(role: RolePermissions, permission: Permission): void {
  role.permissionMask |= flag(permission);
}

export function revoke(role: RolePermissions, permission: Permission): void {
  role.permissionMask &= ~flag(permission);
}

/** Whether a role describes staff rather than an external consumer. */
export function isStaffRole(role: Pick<Role, 'scope'>): boolean {
  return role.scope !== 'SELF';
}

/** Whether an installation defined this role rather than the seed. */
export function isCustomRole(role: Pick<Role, 'code'>): boolean {
  return role.code === null;
}

/** Whether a seeded role still holds exactly the permissions it was seeded with. */
export function matchesSeededDefaults(role: Pick<Role, 'code' | 'permissionMask'>): boolean {
  return role.code !== null && role.permissionMask === seededMask(role.code);
}
