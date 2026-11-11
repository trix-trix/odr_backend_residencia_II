import { describe, expect, it } from 'vitest';

import { adminPermissions, adminSections } from './sections';

describe('admin sections', () => {
  it('opens the menu to holders of each administration permission', () => {
    expect(adminPermissions).toEqual(
      expect.arrayContaining([
        'CATEGORY_MANAGE',
        'SECTOR_MANAGE',
        'STAFF_VIEW',
        'STAFF_PERMISSIONS',
      ]),
    );
  });

  it('keeps every screen under the administration path', () => {
    for (const section of adminSections) {
      expect(section.to.startsWith('/administracao/')).toBe(true);
    }
  });
});
