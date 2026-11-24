import { CategoryList } from '@residencia/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { signInConsumer, signInEmployee } from '../../support/admin';
import { insertCategory, insertEmployee } from '../../support/fixtures';
import { type Harness, startHarness } from '../../support/harness';

describe('category list cache', () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startHarness();
  });
  beforeEach(async () => {
    await harness.reset();
  });
  afterAll(async () => {
    await harness.close();
  });

  const list = async () =>
    CategoryList.parse((await (await signInConsumer(harness)).get('/api/categories')).json());

  it('serves the list from cache and evicts it when an admin writes', async () => {
    const admin = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '60000000001',
      code: 'ADMIN',
      sectorId: null,
    });
    const adminBrowser = await signInEmployee(harness, admin.id);

    await insertCategory(harness.db, harness.company.id, 'Alpha');
    // First read misses the cache and stores the list.
    expect(await list()).toHaveLength(1);

    // A direct insert bypasses the route, so no eviction: the cached list still hides it.
    await insertCategory(harness.db, harness.company.id, 'Bravo');
    expect(await list()).toHaveLength(1);

    // Creating through the admin route evicts, so the next read reflects the database.
    const created = await adminBrowser.post('/api/admin/categories', { name: 'Charlie' });
    expect(created.statusCode).toBe(201);
    expect(await list()).toHaveLength(3);
  });
});
