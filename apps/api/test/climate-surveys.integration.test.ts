import { randomUUID } from 'node:crypto';

import { ClimateSurveyList, ClimateSurveySummary } from '@residencia/contracts';
import { asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  auditLog,
  climateSurvey,
  climateSurveyAnswer,
  climateSurveyParticipation,
  climateSurveyQuestion,
} from '../src/db/schema';
import { signInStaff, validCpf } from './support/admin';
import {
  insertClimateSurvey,
  insertCompany,
  insertEmployee,
  violatedConstraint,
} from './support/fixtures';
import { type Browser, type Harness, startHarness } from './support/harness';

describe('staff climate survey', () => {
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

  const columnsOf = async (table: string) =>
    (
      await harness.db.execute<{ column_name: string }>(sql`
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = ${table} ORDER BY column_name`)
    ).rows.map((row) => row.column_name);

  let cpfSeed = 100_000_000;
  /** A signed-in employee of the harness company holding a seeded role. */
  const staff = (code: 'ADMIN' | 'MANAGER' | 'MEDIATOR' = 'MEDIATOR') =>
    signInStaff(harness, code, validCpf(String(cpfSeed++)));

  const create = async (as: Browser, title = 'Clima 2026') => {
    const response = await as.post('/api/climate-surveys', { title });
    expect(response.statusCode, response.body).toBe(201);
    return ClimateSurveySummary.parse(response.json());
  };

  describe('cycle management', () => {
    it('creates a draft cycle holding the default questions', async () => {
      const admin = await staff('ADMIN');
      const created = await create(admin, '  Clima do 1º semestre  ');
      expect(created).toMatchObject({
        title: 'Clima do 1º semestre',
        status: 'DRAFT',
        openedAt: null,
        closedAt: null,
        respondents: 0,
      });

      const questions = await harness.db
        .select()
        .from(climateSurveyQuestion)
        .where(eq(climateSurveyQuestion.surveyId, created.id))
        .orderBy(asc(climateSurveyQuestion.position));
      expect(questions.map((q) => q.prompt)).toEqual([
        expect.stringMatching(/liderança/i),
        expect.stringMatching(/carga de trabalho/i),
        expect.stringMatching(/comunicação/i),
        expect.stringMatching(/perten/i),
        expect.stringMatching(/recomend/i),
        expect.any(String),
      ]);
      expect(questions.map((q) => [q.position, q.answerType, q.required])).toEqual([
        [1, 'SCORE', true],
        [2, 'SCORE', true],
        [3, 'SCORE', true],
        [4, 'SCORE', true],
        [5, 'SCORE', true],
        [6, 'TEXT', false],
      ]);
    });

    it('opens a draft and closes an open cycle', async () => {
      const admin = await staff('ADMIN');
      const created = await create(admin);

      const opened = await admin.post(`/api/climate-surveys/${created.id}/open`);
      expect(opened.statusCode, opened.body).toBe(200);
      const open = ClimateSurveySummary.parse(opened.json());
      expect(open.status).toBe('OPEN');
      expect(open.openedAt).not.toBeNull();
      expect(open.closedAt).toBeNull();

      const closed = await admin.post(`/api/climate-surveys/${created.id}/close`);
      expect(closed.statusCode, closed.body).toBe(200);
      const done = ClimateSurveySummary.parse(closed.json());
      expect(done.status).toBe('CLOSED');
      expect(done.openedAt).toBe(open.openedAt);
      expect(done.closedAt).not.toBeNull();
    });

    it('refuses transitions out of order and leaves the cycle unchanged', async () => {
      const admin = await staff('ADMIN');
      const created = await create(admin);
      expect((await admin.post(`/api/climate-surveys/${created.id}/close`)).statusCode).toBe(409);
      expect((await admin.post(`/api/climate-surveys/${created.id}/open`)).statusCode).toBe(200);
      expect((await admin.post(`/api/climate-surveys/${created.id}/open`)).statusCode).toBe(409);
      expect((await admin.post(`/api/climate-surveys/${created.id}/close`)).statusCode).toBe(200);
      expect((await admin.post(`/api/climate-surveys/${created.id}/open`)).statusCode).toBe(409);
      expect((await admin.post(`/api/climate-surveys/${created.id}/close`)).statusCode).toBe(409);

      const [row] = await harness.db
        .select()
        .from(climateSurvey)
        .where(eq(climateSurvey.id, created.id));
      expect(row!.status).toBe('CLOSED');
    });

    it('refuses to open a second cycle while one is open, also when both are opened at once', async () => {
      const admin = await staff('ADMIN');
      const first = await create(admin, 'Primeiro');
      const second = await create(admin, 'Segundo');
      const third = await create(admin, 'Terceiro');

      const both = await Promise.all([
        admin.post(`/api/climate-surveys/${first.id}/open`),
        admin.post(`/api/climate-surveys/${second.id}/open`),
      ]);
      expect(both.map((response) => response.statusCode).sort()).toEqual([200, 409]);
      expect((await admin.post(`/api/climate-surveys/${third.id}/open`)).statusCode).toBe(409);
    });

    it('audits create, open and close once each, and nothing that failed', async () => {
      const admin = await staff('ADMIN');
      const created = await create(admin, 'Clima auditado');
      await admin.post(`/api/climate-surveys/${created.id}/open`);
      await admin.post(`/api/climate-surveys/${created.id}/open`); // 409: not audited
      await admin.post(`/api/climate-surveys/${created.id}/close`);

      const entries = await harness.db.select().from(auditLog).orderBy(asc(auditLog.createdAt));
      expect(entries.map((entry) => entry.action)).toEqual([
        'CLIMATE_SURVEY_CREATED',
        'CLIMATE_SURVEY_OPENED',
        'CLIMATE_SURVEY_CLOSED',
      ]);
      for (const entry of entries) {
        expect(entry).toMatchObject({
          employeeId: admin.id,
          targetType: 'climate_survey',
          targetId: created.id,
          metadata: { title: 'Clima auditado' },
        });
      }
    });

    it('lists the company cycles newest first with their respondent counts', async () => {
      const admin = await staff('ADMIN');
      const older = await create(admin, 'Antigo');
      const newer = await create(admin, 'Novo');
      const someone = await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: validCpf('987654321'),
        code: 'MEDIATOR',
      });
      await harness.db.insert(climateSurveyParticipation).values({
        id: randomUUID(),
        version: 0,
        companyId: harness.company.id,
        surveyId: older.id,
        employeeId: someone.id,
      });
      const elsewhere = await insertCompany(harness.db, 'other-company');
      await insertClimateSurvey(harness.db, { companyId: elsewhere.id });

      const response = await admin.get('/api/climate-surveys');
      expect(response.statusCode).toBe(200);
      const list = ClimateSurveyList.parse(response.json());
      expect(list.map((cycle) => [cycle.id, cycle.respondents])).toEqual([
        [newer.id, 0],
        [older.id, 1],
      ]);
    });

    it('answers 404 for another company’s cycle', async () => {
      const admin = await staff('ADMIN');
      const elsewhere = await insertCompany(harness.db, 'other-company');
      const { survey } = await insertClimateSurvey(harness.db, {
        companyId: elsewhere.id,
        status: 'DRAFT',
      });
      expect((await admin.post(`/api/climate-surveys/${survey.id}/open`)).statusCode).toBe(404);
      expect((await admin.post(`/api/climate-surveys/${survey.id}/close`)).statusCode).toBe(404);
    });

    it('refuses staff without CLIMATE_SURVEY_MANAGE and visitors', async () => {
      const admin = await staff('ADMIN');
      const created = await create(admin);
      for (const code of ['MANAGER', 'MEDIATOR'] as const) {
        const other = await staff(code);
        expect((await other.get('/api/climate-surveys')).statusCode, code).toBe(403);
        expect((await other.post('/api/climate-surveys', { title: 'x' })).statusCode, code).toBe(
          403,
        );
        expect((await other.post(`/api/climate-surveys/${created.id}/open`)).statusCode).toBe(403);
        expect((await other.post(`/api/climate-surveys/${created.id}/close`)).statusCode).toBe(403);
      }
      const visitor = harness.browser();
      expect((await visitor.get('/api/climate-surveys')).statusCode).toBe(401);
    });
  });

  describe('storage', () => {
    // CLIM-05.5: any column added to either table can become a link between a person and an answer.
    it('stores answers with only company, cycle, question and value', async () => {
      expect(await columnsOf('climate_survey_answer')).toStrictEqual(
        ['company_id', 'id', 'question_id', 'score', 'survey_id', 'text', 'version'].sort(),
      );
    });

    it('stores participation with no timestamp and nothing pointing at an answer', async () => {
      expect(await columnsOf('climate_survey_participation')).toStrictEqual(
        ['company_id', 'employee_id', 'id', 'survey_id', 'version'].sort(),
      );
    });

    it('allows one participation per employee and cycle', async () => {
      const { survey } = await insertClimateSurvey(harness.db, { companyId: harness.company.id });
      const staff = await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: '52998224725',
        code: 'MEDIATOR',
      });
      const row = () => ({
        id: randomUUID(),
        version: 0,
        companyId: harness.company.id,
        surveyId: survey.id,
        employeeId: staff.id,
      });
      await harness.db.insert(climateSurveyParticipation).values(row());
      expect(
        await violatedConstraint(harness.db.insert(climateSurveyParticipation).values(row())),
      ).toBe('climate_survey_participation_unique');
    });

    it('allows one open cycle per company', async () => {
      await insertClimateSurvey(harness.db, { companyId: harness.company.id });
      expect(
        await violatedConstraint(
          insertClimateSurvey(harness.db, { companyId: harness.company.id, status: 'OPEN' }),
        ),
      ).toBe('climate_survey_one_open_per_company');
      await insertClimateSurvey(harness.db, { companyId: harness.company.id, status: 'CLOSED' });
    });

    it('ties the timestamps to the status', async () => {
      const { survey } = await insertClimateSurvey(harness.db, {
        companyId: harness.company.id,
        status: 'DRAFT',
      });
      expect(
        await violatedConstraint(
          harness.db
            .update(climateSurvey)
            .set({ status: 'OPEN' })
            .where(sql`${climateSurvey.id} = ${survey.id}`),
        ),
      ).toBe('climate_survey_opened_unless_draft');
      expect(
        await violatedConstraint(
          harness.db
            .update(climateSurvey)
            .set({ status: 'CLOSED', openedAt: new Date() })
            .where(sql`${climateSurvey.id} = ${survey.id}`),
        ),
      ).toBe('climate_survey_closed_when_closed');
    });

    it('refuses an answer to a question of another cycle, and malformed values', async () => {
      const first = await insertClimateSurvey(harness.db, { companyId: harness.company.id });
      const second = await insertClimateSurvey(harness.db, {
        companyId: harness.company.id,
        status: 'CLOSED',
      });
      const answer = (values: Partial<typeof climateSurveyAnswer.$inferInsert>) =>
        harness.db.insert(climateSurveyAnswer).values({
          id: randomUUID(),
          version: 0,
          companyId: harness.company.id,
          surveyId: first.survey.id,
          questionId: first.question.id,
          ...values,
        });
      expect(await violatedConstraint(answer({ questionId: second.question.id, score: 3 }))).toBe(
        'climate_survey_answer_question_fk',
      );
      expect(await violatedConstraint(answer({ score: 6 }))).toBe(
        'climate_survey_answer_score_range',
      );
      expect(await violatedConstraint(answer({}))).toBe('climate_survey_answer_one_value');
      expect(await violatedConstraint(answer({ score: 2, text: 'e texto' }))).toBe(
        'climate_survey_answer_one_value',
      );
    });
  });
});
