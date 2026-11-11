import { CategoryList } from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { category } from '../src/db/schema';
import { insertCategory, insertCompany } from './support/fixtures';
import { type Harness, startHarness } from './support/harness';

describe('category catalog', () => {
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

  it('requires authentication', async () => {
    expect((await harness.browser().get('/api/categories')).statusCode).toBe(401);
  });

  it('lists only enabled categories from the session company, in name order', async () => {
    const other = await insertCompany(harness.db, 'another-company');
    await insertCategory(harness.db, other.id, 'Private category');
    await insertCategory(harness.db, harness.company.id, 'Outros');
    const billing = await insertCategory(harness.db, harness.company.id, 'Cobrança');
    const disabled = await insertCategory(harness.db, harness.company.id, 'Disabled');
    await harness.db
      .update(category)
      .set({ enabled: false, version: disabled.version + 1 })
      .where(eq(category.id, disabled.id));
    const browser = harness.browser();
    await browser.csrf();
    expect((await browser.post('/api/auth/anonymous')).statusCode).toBe(201);
    const response = await browser.get('/api/categories');
    expect(response.statusCode).toBe(200);
    const rows = CategoryList.parse(response.json());
    expect(rows.map((row) => row.name)).toEqual(['Cobrança', 'Outros']);
    expect(rows[0]?.id).toBe(billing.id);
    expect(response.json<unknown[]>()[0]).not.toHaveProperty('companyId');
  });

  it('returns an empty list when no categories are configured', async () => {
    const browser = harness.browser();
    await browser.csrf();
    await browser.post('/api/auth/anonymous');
    const response = await browser.get('/api/categories');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });
});
