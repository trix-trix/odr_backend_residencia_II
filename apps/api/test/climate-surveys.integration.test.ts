import { randomUUID } from 'node:crypto';

import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { climateSurvey, climateSurveyAnswer, climateSurveyParticipation } from '../src/db/schema';
import { insertClimateSurvey, insertEmployee, violatedConstraint } from './support/fixtures';
import { type Harness, startHarness } from './support/harness';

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
