import { readFileSync } from 'node:fs';
import path from 'node:path';

import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { connectDatabase, migrationsFolder } from '../src/db';
import { role } from '../src/db/schema';
import { toMask } from '../src/modules/permissions/permissions';
import { TEST_DATABASE_URL } from './support/environment';
import { insertCompany } from './support/fixtures';
import { clearDatabase } from './support/harness';

const BIT_21 = toMask(['CLIMATE_SURVEY_MANAGE']);

/**
 * Migrations run once, on an empty test database, so the backfill never meets a role there. This
 * replays its SQL over roles shaped as before the permission existed.
 */
describe('CLIMATE_SURVEY_MANAGE backfill migration', () => {
  let database: ReturnType<typeof connectDatabase>;
  const db = () => database.db;

  beforeAll(() => {
    database = connectDatabase(TEST_DATABASE_URL);
  });

  beforeEach(async () => {
    await clearDatabase(db());
  });

  afterAll(async () => {
    await clearDatabase(db());
    await database.close();
  });

  it('adds bit 21 to every ADMIN role and leaves the other roles alone', async () => {
    const company = await insertCompany(db(), 'backfill-co');
    // As every company looked before the permission existed.
    await db()
      .update(role)
      .set({ permissionMask: sql`${role.permissionMask} & ~${BIT_21}::bigint` })
      .where(eq(role.companyId, company.id));
    const before = await db().select().from(role).where(eq(role.companyId, company.id));

    const file = readFileSync(
      path.join(migrationsFolder(), '0029_climate_survey_manage_admin_backfill.sql'),
      'utf8',
    );
    await db().execute(sql.raw(file));

    for (const old of before) {
      const [now] = await db()
        .select()
        .from(role)
        .where(and(eq(role.companyId, company.id), eq(role.id, old.id)));
      const expected = old.code === 'ADMIN' ? old.permissionMask | BIT_21 : old.permissionMask;
      expect(now!.permissionMask, old.code ?? old.name).toBe(expected);
    }
    expect(before.some((row) => row.code === 'ADMIN')).toBe(true);
  });
});
