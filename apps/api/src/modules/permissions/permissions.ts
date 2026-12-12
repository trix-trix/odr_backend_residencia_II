import { AccessScope, Permission, type RoleCode } from '@residencia/contracts';

// The bit each permission is stored as in role.permission_mask. A database
// contract: never renumber or reuse a bit. The column is a signed BIGINT, so
// bits 0–62 are usable.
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
  DENUNCIATION_VIEW: 20,
  CLIMATE_SURVEY_MANAGE: 21,
} as const satisfies Record<Permission, number>;

export const ALL_PERMISSIONS = Permission.options;

const flag = (permission: Permission) => 1n << BigInt(PERMISSION_BITS[permission]);

export const toMask = (permissions: Iterable<Permission>) =>
  [...permissions].reduce((mask, permission) => mask | flag(permission), 0n);

/** Unknown bits are ignored, so an older build reading a newer row degrades instead of failing. */
export const fromMask = (mask: bigint) =>
  ALL_PERMISSIONS.filter((permission) => (mask & flag(permission)) !== 0n);

export const unknownBits = (mask: bigint) => mask & ~toMask(ALL_PERMISSIONS);

// Consumers hold no role, so no edit to the role table can widen what they do.
export const CONSUMER_PERMISSIONS: readonly Permission[] = [
  'TICKET_SUBMIT',
  'TICKET_VIEW_OWN',
  'TICKET_REPLY',
  'SURVEY_RESPOND',
];

const MEDIATOR: readonly Permission[] = [
  'TICKET_VIEW_ASSIGNED',
  'TICKET_RESPOND',
  'TICKET_PRIORITIZE',
  'TICKET_CLOSE',
  'MEDIATION_CONDUCT',
  'MEDIATION_FORMALIZE',
];

// Factory settings of the seeded roles, created for each company when it signs up. The names
// and descriptions are Portuguese because they are what staff see until an admin renames them.
export const SEEDED_ROLES: Record<
  RoleCode,
  { name: string; description: string; scope: AccessScope; permissions: readonly Permission[] }
> = {
  MEDIATOR: {
    name: 'Mediador',
    description: 'Atende e media os chamados do seu setor.',
    scope: 'SECTOR',
    permissions: MEDIATOR,
  },
  MANAGER: {
    name: 'Gerente',
    description: 'Supervisiona um setor e administra o acesso da equipe nele.',
    scope: 'SECTOR',
    permissions: fromMask(
      toMask([
        ...MEDIATOR,
        'TICKET_VIEW_ALL',
        'TICKET_ASSIGN',
        'STAFF_VIEW',
        'STAFF_MANAGE',
        'STAFF_PERMISSIONS',
        'REPORT_VIEW',
        'REPORT_EXPORT',
      ]),
    ),
  },
  ADMIN: {
    name: 'Administrador',
    description: 'Administra a empresa, incluindo configuração e identidade visual.',
    scope: 'INSTALLATION',
    permissions: ALL_PERMISSIONS,
  },
};

export const seededMask = (code: RoleCode) => toMask(SEEDED_ROLES[code].permissions);

/** Scopes run narrowest to widest: SELF, SECTOR, FILIAL, INSTALLATION. */
export const scopeIncludes = (scope: AccessScope, other: AccessScope) =>
  AccessScope.options.indexOf(scope) >= AccessScope.options.indexOf(other);

{
  const bits = Object.values(PERMISSION_BITS);
  if (new Set(bits).size !== bits.length || bits.some((bit) => bit < 0 || bit > 62)) {
    throw new Error('Permission bits must be unique and within 0–62');
  }
}
