import { describe, expect, it } from 'vitest';

import { Permission } from '@residencia/contracts';

import { groupedPermissions, permissionLabel } from './permission-groups';

describe('permission groups', () => {
  it('lists every permission in the contracts', () => {
    expect(new Set(groupedPermissions)).toEqual(new Set(Permission.options));
  });

  it('lists no permission twice', () => {
    expect(groupedPermissions).toHaveLength(new Set(groupedPermissions).size);
  });

  it('labels a permission in Portuguese', () => {
    expect(permissionLabel('TICKET_RESPOND')).toBe('Atender chamados');
  });
});
