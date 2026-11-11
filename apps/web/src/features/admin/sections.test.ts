import { describe, expect, it } from 'vitest';

import { adminPermissions, adminSections } from './sections';

describe('admin sections', () => {
  it('opens the menu to holders of INSTALLATION_CONFIGURE or SECTOR_MANAGE only', () => {
    expect([...new Set(adminPermissions)].sort()).toEqual([
      'INSTALLATION_CONFIGURE',
      'SECTOR_MANAGE',
    ]);
  });

  it('gates every screen that calls /api/admin/ on INSTALLATION_CONFIGURE', () => {
    for (const section of adminSections) {
      expect(section.permission).toBe(
        section.title === 'Setores' ? 'SECTOR_MANAGE' : 'INSTALLATION_CONFIGURE',
      );
    }
  });

  it('keeps every screen under the administration path', () => {
    for (const section of adminSections) {
      expect(section.to.startsWith('/administracao/')).toBe(true);
    }
  });
});
