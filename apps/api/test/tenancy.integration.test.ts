import { randomUUID } from 'node:crypto';

import { eq, sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { connectDatabase, postgresError, withCompany } from '../src/db';
import {
  type Company,
  attachment,
  category,
  climateSurveyAnswer,
  climateSurveyParticipation,
  climateSurveyQuestion,
  consumer,
  employee,
  role,
  sector,
  ticket,
} from '../src/db/schema';
import { TEST_DATABASE_URL } from './support/environment';
import {
  insertAnonymousConsumer,
  insertCategory,
  insertClimateSurvey,
  insertCompany,
  insertEmployee,
  insertSector,
  insertTicket,
  newTicket,
  violatedConstraint,
} from './support/fixtures';
import { clearDatabase } from './support/harness';

const COMPANY_OWNED = [
  'role',
  'consumer',
  'sector',
  'employee',
  'category',
  'ticket',
  'ticket_event',
  'conversation',
  'message',
  'attachment',
  'notification',
  'notification_outbox',
  'satisfaction_survey',
  'company_branding',
  'mediation',
  'agreement',
  'agreement_acceptance',
  'agreement_signed_document',
  'audit_log',
  'password_reset_token',
  'company_ai_settings',
  'company_mediation_settings',
  'climate_survey',
  'climate_survey_question',
  'climate_survey_participation',
  'climate_survey_answer',
];

/**
 * Isolation between companies sharing one database. The connecting user owns the
 * tables (and is a superuser here), so row-level security only applies inside
 * withCompany, which switches to the `residencia_app` role. These tests prove
 * that, and that the composite foreign keys hold for writers that bypass it.
 */
describe('tenancy', () => {
  let database: ReturnType<typeof connectDatabase>;
  let a: Company;
  let b: Company;

  const db = () => database.db;

  async function seedCompany(company: Company, cpf: string) {
    const home = await insertSector(db(), company.id, 'Atendimento');
    const kind = await insertCategory(db(), company.id, 'Cobrança', { sectorId: home.id });
    const buyer = await insertAnonymousConsumer(db(), company.id);
    const staff = await insertEmployee(db(), { companyId: company.id, cpf, code: 'MEDIATOR' });
    const filed = await insertTicket(db(), {
      companyId: company.id,
      consumerId: buyer.id,
      categoryId: kind.id,
    });
    return { home, kind, buyer, staff, filed };
  }
  let ofA: Awaited<ReturnType<typeof seedCompany>>;
  let ofB: Awaited<ReturnType<typeof seedCompany>>;

  beforeAll(() => {
    database = connectDatabase(TEST_DATABASE_URL);
  });

  beforeEach(async () => {
    await clearDatabase(db());
    a = await insertCompany(db(), 'company-a');
    b = await insertCompany(db(), 'company-b');
    ofA = await seedCompany(a, '52998224725');
    ofB = await seedCompany(b, '52998224725'); // One person, staff in both.
  });

  afterAll(async () => {
    await clearDatabase(db());
    await database.close();
  });

  describe('row-level security', () => {
    it('would show everything to the connecting user, which is why withCompany switches role', async () => {
      // Not a guarantee to rely on, but the premise of the other tests: without the role switch
      // this user is exempt, so a policy that was never applied would pass them unnoticed.
      expect(await db().$count(sector)).toBe(2);
      expect(await db().$count(ticket)).toBe(2);
    });

    it('shows a company only its own rows, even when asked for another’s by id', async () => {
      await withCompany(db(), a.id, async (tx) => {
        expect((await tx.select().from(sector)).map((row) => row.id)).toStrictEqual([ofA.home.id]);
        expect((await tx.select().from(ticket)).map((row) => row.id)).toStrictEqual([ofA.filed.id]);
        expect(await tx.select().from(sector).where(eq(sector.id, ofB.home.id))).toStrictEqual([]);
        expect(
          await tx.select().from(ticket).where(eq(ticket.trackingCode, ofB.filed.trackingCode)),
        ).toStrictEqual([]);
        expect(await tx.select().from(consumer).where(eq(consumer.id, ofB.buyer.id))).toHaveLength(
          0,
        );
        // Roles too: B's are invisible, only A's three show.
        expect(await tx.select().from(role)).toHaveLength(3);
      });
      await withCompany(db(), b.id, async (tx) => {
        expect((await tx.select().from(sector)).map((row) => row.id)).toStrictEqual([ofB.home.id]);
      });
    });

    it('refuses an insert into another company, and accepts one into its own', async () => {
      const intruder = (companyId: string) => ({
        id: randomUUID(),
        version: 0,
        companyId,
        name: 'Intruso',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const failure = await withCompany(db(), a.id, (tx) =>
        tx.insert(sector).values(intruder(b.id)),
      ).then(
        () => null,
        (error: unknown) => postgresError(error),
      );
      expect(failure?.code).toBe('42501'); // new row violates row-level security policy

      const own = intruder(a.id);
      await withCompany(db(), a.id, (tx) => tx.insert(sector).values(own));
      expect(await withCompany(db(), a.id, (tx) => tx.$count(sector))).toBe(2);
      expect(await withCompany(db(), b.id, (tx) => tx.$count(sector))).toBe(1);
    });

    it('cannot move a row to another company, update or delete one that is not its own', async () => {
      const moved = await withCompany(db(), a.id, (tx) =>
        tx.update(sector).set({ companyId: b.id }).where(eq(sector.id, ofA.home.id)),
      ).then(
        () => null,
        (error: unknown) => postgresError(error),
      );
      expect(moved?.code).toBe('42501');

      await withCompany(db(), a.id, async (tx) => {
        const updated = await tx
          .update(sector)
          .set({ name: 'Sequestrado' })
          .where(eq(sector.id, ofB.home.id))
          .returning();
        const deleted = await tx.delete(ticket).where(eq(ticket.id, ofB.filed.id)).returning();
        expect(updated).toHaveLength(0);
        expect(deleted).toHaveLength(0);
      });
      const [intact] = await db().select().from(sector).where(eq(sector.id, ofB.home.id));
      expect(intact!.name).toBe('Atendimento');
      expect(await db().$count(ticket, eq(ticket.id, ofB.filed.id))).toBe(1);
    });

    it('selects nothing, rather than failing, when no company was chosen', async () => {
      const rows = await db().transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL ROLE residencia_app`);
        return tx.select().from(sector);
      });
      expect(rows).toStrictEqual([]);
    });

    it('survives a reused connection whose setting was left empty by an earlier transaction', async () => {
      const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
      await client.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('app.company_id', $1, true)", [a.id]);
        await client.query('COMMIT');
        // The setting now reads '' on this connection, which is not a uuid.
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE residencia_app');
        const result = await client.query('SELECT id FROM sector');
        await client.query('COMMIT');
        expect(result.rowCount).toBe(0);
      } finally {
        await client.end();
      }
    });

    it('keeps companies apart when requests interleave on pooled connections', async () => {
      const seen = await Promise.all(
        Array.from({ length: 40 }, (_, index) => {
          const [own, other] = index % 2 === 0 ? [a, ofB] : [b, ofA];
          return withCompany(db(), own.id, async (tx) => ({
            ids: (await tx.select().from(sector)).map((row) => row.id),
            other: other.home.id,
          }));
        }),
      );
      for (const { ids, other } of seen) {
        expect(ids).toHaveLength(1);
        expect(ids).not.toContain(other);
      }
    });

    it('leaves the connection as the owner afterwards', async () => {
      await withCompany(db(), a.id, async () => undefined);
      const result = await db().execute<{ current_user: string }>(sql`SELECT current_user`);
      expect(result.rows[0]!.current_user).not.toBe('residencia_app');
      expect(await db().$count(sector)).toBe(2);
    });

    it('covers every company-owned table with a policy and a grant', async () => {
      const found = await db().execute<{ table_name: string }>(sql`
        SELECT table_name FROM information_schema.columns
        WHERE table_schema = 'public' AND column_name = 'company_id' ORDER BY table_name`);
      const tables = found.rows.map((row) => row.table_name);
      expect(tables).toStrictEqual([...COMPANY_OWNED].sort());

      for (const table of tables) {
        const secured = await db().execute<{ rls: boolean; policies: string }>(sql`
          SELECT c.relrowsecurity AS rls,
                 (SELECT count(*) FROM pg_policies p
                   WHERE p.schemaname = 'public' AND p.tablename = c.relname
                     AND p.policyname = 'company_isolation') AS policies
          FROM pg_class c WHERE c.relname = ${table} AND c.relnamespace = 'public'::regnamespace`);
        expect(secured.rows[0], table).toMatchObject({ rls: true, policies: '1' });
        const granted = await db().execute<{ ok: boolean }>(sql`
          SELECT has_table_privilege('residencia_app', ${`public.${table}`}, 'SELECT,INSERT,UPDATE,DELETE') AS ok`);
        expect(granted.rows[0]!.ok, table).toBe(true);
      }
    });

    it('does not secure the company table, which is read before a company is known', async () => {
      const result = await db().execute<{ rls: boolean }>(
        sql`SELECT relrowsecurity AS rls FROM pg_class WHERE relname = 'company' AND relnamespace = 'public'::regnamespace`,
      );
      expect(result.rows[0]!.rls).toBe(false);
    });
  });

  describe('composite foreign keys', () => {
    it('refuse a reference into another company even for a writer that bypasses RLS', async () => {
      expect(
        await violatedConstraint(
          db()
            .insert(ticket)
            .values(
              newTicket({ companyId: a.id, consumerId: ofA.buyer.id, categoryId: ofB.kind.id }),
            ),
        ),
      ).toBe('ticket_category_fk');
      expect(
        await violatedConstraint(
          db()
            .insert(ticket)
            .values(
              newTicket({ companyId: a.id, consumerId: ofB.buyer.id, categoryId: ofA.kind.id }),
            ),
        ),
      ).toBe('ticket_consumer_fk');
      expect(
        await violatedConstraint(
          db().update(ticket).set({ assigneeId: ofB.staff.id }).where(eq(ticket.id, ofA.filed.id)),
        ),
      ).toBe('ticket_assignee_fk');
      expect(
        await violatedConstraint(
          db().update(ticket).set({ sectorId: ofB.home.id }).where(eq(ticket.id, ofA.filed.id)),
        ),
      ).toBe('ticket_sector_fk');
      expect(
        await violatedConstraint(
          db().update(employee).set({ sectorId: ofB.home.id }).where(eq(employee.id, ofA.staff.id)),
        ),
      ).toBe('employee_sector_fk');
      expect(
        await violatedConstraint(
          db()
            .update(category)
            .set({ defaultSectorId: ofB.home.id })
            .where(eq(category.id, ofA.kind.id)),
        ),
      ).toBe('category_default_sector_fk');
      expect(
        await violatedConstraint(
          db()
            .insert(attachment)
            .values({
              id: randomUUID(),
              version: 0,
              companyId: a.id,
              ticketId: ofB.filed.id,
              status: 'READY',
              storageKey: `companies/${a.id}/tickets/${randomUUID()}`,
              filename: 'x.pdf',
              contentType: 'application/pdf',
              sizeBytes: 1,
              sha256: 'a'.repeat(64),
              uploadedByKind: 'SYSTEM',
              uploadedAt: new Date(),
            }),
        ),
      ).toBe('attachment_ticket_fk');
    });

    it('refuse climate survey rows that point into another company', async () => {
      const ofAClimate = await insertClimateSurvey(db(), { companyId: a.id });
      const ofBClimate = await insertClimateSurvey(db(), { companyId: b.id });
      expect(
        await violatedConstraint(
          db().insert(climateSurveyQuestion).values({
            id: randomUUID(),
            version: 0,
            companyId: a.id,
            surveyId: ofBClimate.survey.id,
            position: 2,
            prompt: 'Carga de trabalho',
            answerType: 'SCORE',
            required: true,
          }),
        ),
      ).toBe('climate_survey_question_survey_fk');
      const participation = { id: randomUUID(), version: 0, companyId: a.id };
      expect(
        await violatedConstraint(
          db()
            .insert(climateSurveyParticipation)
            .values({ ...participation, surveyId: ofAClimate.survey.id, employeeId: ofB.staff.id }),
        ),
      ).toBe('climate_survey_participation_employee_fk');
      expect(
        await violatedConstraint(
          db()
            .insert(climateSurveyParticipation)
            .values({ ...participation, surveyId: ofBClimate.survey.id, employeeId: ofA.staff.id }),
        ),
      ).toBe('climate_survey_participation_survey_fk');
      expect(
        await violatedConstraint(
          db().insert(climateSurveyAnswer).values({
            id: randomUUID(),
            version: 0,
            companyId: a.id,
            surveyId: ofBClimate.survey.id,
            questionId: ofBClimate.question.id,
            score: 3,
          }),
        ),
      ).toBe('climate_survey_answer_question_fk');
    });

    it('refuse an employee holding a role from another company', async () => {
      const [foreignRole] = await db().select().from(role).where(eq(role.companyId, b.id));
      expect(
        await violatedConstraint(
          db()
            .update(employee)
            .set({ roleId: foreignRole!.id })
            .where(eq(employee.id, ofA.staff.id)),
        ),
      ).toBe('employee_role_fk');
    });
  });

  describe('uniqueness', () => {
    it('is per company for names, emails, CPFs and roles', async () => {
      // seedCompany already put the same sector, category, role code and employee CPF in both.
      expect(await db().$count(employee, eq(employee.cpf, '52998224725'))).toBe(2);

      expect(await violatedConstraint(insertSector(db(), a.id, 'Atendimento'))).toBe(
        'sector_name_unique',
      );
      expect(await violatedConstraint(insertCategory(db(), a.id, 'Cobrança'))).toBe(
        'category_name_unique',
      );
      expect(
        await violatedConstraint(
          insertEmployee(db(), { companyId: a.id, cpf: '52998224725', code: 'ADMIN' }),
        ),
      ).toBe('employee_cpf_unique');
    });

    it('stays global for random values', async () => {
      expect(
        await violatedConstraint(
          db()
            .insert(ticket)
            .values(
              newTicket({
                companyId: b.id,
                consumerId: ofB.buyer.id,
                categoryId: ofB.kind.id,
                trackingCode: ofA.filed.trackingCode,
              }),
            ),
        ),
      ).toBe('ticket_tracking_code_unique');
    });
  });
});
