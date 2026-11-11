import type { AccountResponse } from '@residencia/contracts';
import { describe, expect, it } from 'vitest';

import {
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  isAnonymousConsumer,
  isIdentifiedConsumer,
  isStaff,
} from './permissions';

function account(overrides: Partial<AccountResponse> = {}): AccountResponse {
  return {
    id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
    name: 'Ana',
    email: null,
    kind: 'CONSUMER',
    anonymous: false,
    scope: 'SELF',
    role: null,
    permissions: [],
    ...overrides,
  };
}

const staff = (overrides: Partial<AccountResponse> = {}) =>
  account({ kind: 'EMPLOYEE', scope: 'SECTOR', ...overrides });

describe('hasPermission', () => {
  it('is true when the permission is held', () => {
    expect(hasPermission(account({ permissions: ['TICKET_SUBMIT'] }), 'TICKET_SUBMIT')).toBe(true);
  });

  it('is false when the permission is not held', () => {
    expect(hasPermission(account({ permissions: ['TICKET_SUBMIT'] }), 'TICKET_CLOSE')).toBe(false);
  });

  it('is false for null and undefined accounts', () => {
    expect(hasPermission(null, 'TICKET_SUBMIT')).toBe(false);
    expect(hasPermission(undefined, 'TICKET_SUBMIT')).toBe(false);
  });
});

describe('hasAnyPermission', () => {
  it('is false for an empty list', () => {
    expect(hasAnyPermission(account({ permissions: ['TICKET_SUBMIT'] }), [])).toBe(false);
  });

  it('is true when one of the listed permissions is held', () => {
    const held = account({ permissions: ['TICKET_VIEW_OWN'] });
    expect(hasAnyPermission(held, ['TICKET_CLOSE', 'TICKET_VIEW_OWN'])).toBe(true);
  });

  it('is false for a null account', () => {
    expect(hasAnyPermission(null, ['TICKET_VIEW_OWN'])).toBe(false);
  });
});

describe('hasAllPermissions', () => {
  it('is true when every listed permission is held', () => {
    const held = account({ permissions: ['TICKET_VIEW_ASSIGNED', 'TICKET_RESPOND'] });
    expect(hasAllPermissions(held, ['TICKET_VIEW_ASSIGNED', 'TICKET_RESPOND'])).toBe(true);
  });

  it('is false when one listed permission is missing', () => {
    const held = account({ permissions: ['TICKET_VIEW_ASSIGNED'] });
    expect(hasAllPermissions(held, ['TICKET_VIEW_ASSIGNED', 'TICKET_RESPOND'])).toBe(false);
  });

  it('is true for an empty list when there is an account', () => {
    expect(hasAllPermissions(account(), [])).toBe(true);
  });

  it('is false for an empty list when there is no account', () => {
    expect(hasAllPermissions(null, [])).toBe(false);
    expect(hasAllPermissions(undefined, [])).toBe(false);
  });
});

describe('isStaff', () => {
  it('is true for an employee', () => {
    expect(isStaff(staff())).toBe(true);
  });

  it('is false for a consumer', () => {
    expect(isStaff(account())).toBe(false);
  });

  it('is false for null', () => {
    expect(isStaff(null)).toBe(false);
  });
});

describe('isAnonymousConsumer', () => {
  it('is true for an anonymous consumer', () => {
    expect(isAnonymousConsumer(account({ anonymous: true, name: null }))).toBe(true);
  });

  it('is false for an identified consumer', () => {
    expect(isAnonymousConsumer(account())).toBe(false);
  });

  it('is false for an employee', () => {
    expect(isAnonymousConsumer(staff())).toBe(false);
  });

  it('is false for null', () => {
    expect(isAnonymousConsumer(null)).toBe(false);
  });
});

describe('isIdentifiedConsumer', () => {
  it('is true for an identified consumer', () => {
    expect(isIdentifiedConsumer(account())).toBe(true);
  });

  it('is false for an anonymous consumer', () => {
    expect(isIdentifiedConsumer(account({ anonymous: true, name: null }))).toBe(false);
  });

  it('is false for an employee', () => {
    expect(isIdentifiedConsumer(staff())).toBe(false);
  });

  it('is false for null', () => {
    expect(isIdentifiedConsumer(null)).toBe(false);
  });
});

describe('role independence', () => {
  it('authorises by permission whatever the role is', () => {
    // An installation-defined cargo has code null; the frontend must not care.
    const customRole = {
      id: '8d1e4f2a-3b5c-4d6e-8f70-1a2b3c4d5e6f',
      code: null,
      name: 'Coordenação de ouvidoria',
      scope: 'FILIAL' as const,
      permissions: ['TICKET_VIEW_ALL' as const],
    };
    const withRole = staff({ role: customRole, permissions: ['TICKET_VIEW_ALL'] });

    expect(hasPermission(withRole, 'TICKET_VIEW_ALL')).toBe(true);
  });
});
