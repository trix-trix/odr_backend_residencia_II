import { Permission } from '@residencia/contracts';

/**
 * The bit each permission is stored as in `role.permission_mask`.
 *
 * These positions are a database contract: never renumber an entry and never
 * reuse the bit of a retired one, or stored roles silently start meaning
 * something else. Gaps left by retired permissions are intentional. A mask
 * holds 64 bits and the column is a signed BIGINT, so 0–62 are usable; past
 * that the carrier has to change, not the guess.
 *
 * The ticket permissions were named CALL_* when the chamado aggregate was
 * called Call. Only the bit is persisted, so the rename cost nothing here.
 */
export const PERMISSION_BITS = {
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
} as const satisfies Record<Permission, number>;

/** Every permission, in the order responses list them. */
export const ALL_PERMISSIONS: readonly Permission[] = Permission.options;

{
  const seen = new Set<number>();
  for (const permission of ALL_PERMISSIONS) {
    const bit = PERMISSION_BITS[permission];
    if (!Number.isInteger(bit) || bit < 0 || bit > 62) {
      throw new Error(`Permission bit out of range for ${permission}: ${bit}`);
    }
    if (seen.has(bit)) {
      throw new Error(`Duplicate permission bit for ${permission}`);
    }
    seen.add(bit);
  }
}

/** A permission as a single-bit mask. */
export function flag(permission: Permission): bigint {
  return 1n << BigInt(PERMISSION_BITS[permission]);
}

export function toMask(permissions: Iterable<Permission>): bigint {
  let mask = 0n;
  for (const permission of permissions) {
    mask |= flag(permission);
  }
  return mask;
}

/**
 * Unpacks a mask, in declaration order. Bits no permission claims are ignored,
 * so an older build reading a row written by a newer one degrades to the
 * permissions it understands instead of failing.
 */
export function fromMask(mask: bigint): Permission[] {
  return ALL_PERMISSIONS.filter((permission) => (mask & flag(permission)) !== 0n);
}

export function maskContains(mask: bigint, permission: Permission): boolean {
  return (mask & flag(permission)) !== 0n;
}

/** The bits of a mask that no current permission claims. */
export function unknownBits(mask: bigint): bigint {
  return mask & ~toMask(ALL_PERMISSIONS);
}

/** Sorts permissions into declaration order, dropping duplicates. */
export function ordered(permissions: Iterable<Permission>): Permission[] {
  const held = new Set(permissions);
  return ALL_PERMISSIONS.filter((permission) => held.has(permission));
}
