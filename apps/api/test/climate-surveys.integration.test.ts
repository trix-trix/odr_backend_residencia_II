import { randomUUID } from 'node:crypto';

import {
  ClimateSurveyList,
  ClimateSurveyResults,
  ClimateSurveySummary,
  CurrentClimateSurvey,
} from '@residencia/contracts';
import { asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  type ClimateSurveyQuestion,
  auditLog,
  climateSurvey,
  climateSurveyAnswer,
  climateSurveyParticipation,
  climateSurveyQuestion,
} from '../src/db/schema';
import {
  requestMeetingAConcurrentEdit,
  signInConsumer,
  signInStaff,
  validCpf,
} from './support/admin';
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

  /** Creates and opens a cycle; returns its id and questions in order. */
  const openCycle = async () => {
    const admin = await staff('ADMIN');
    const created = await create(admin);
    expect((await admin.post(`/api/climate-surveys/${created.id}/open`)).statusCode).toBe(200);
    const questions = await harness.db
      .select()
      .from(climateSurveyQuestion)
      .where(eq(climateSurveyQuestion.surveyId, created.id))
      .orderBy(asc(climateSurveyQuestion.position));
    return { id: created.id, questions, admin };
  };

  /** A valid submission: one score per score question, in order, and the comment if given. */
  const answers = (
    questions: ClimateSurveyQuestion[],
    scores = [5, 4, 3, 2, 1],
    comment?: string,
  ) => ({
    items: [
      ...questions
        .filter((question) => question.answerType === 'SCORE')
        .map((question, index) => ({ questionId: question.id, score: scores[index] })),
      ...questions
        .filter((question) => question.answerType === 'TEXT' && comment !== undefined)
        .map((question) => ({ questionId: question.id, text: comment })),
    ],
  });

  const respond = (as: Browser, surveyId: string, body: object) =>
    as.post(`/api/climate-surveys/${surveyId}/responses`, body);

  const stored = async (surveyId: string) => ({
    participation: (
      await harness.db
        .select()
        .from(climateSurveyParticipation)
        .where(eq(climateSurveyParticipation.surveyId, surveyId))
    ).length,
    answers: (
      await harness.db
        .select()
        .from(climateSurveyAnswer)
        .where(eq(climateSurveyAnswer.surveyId, surveyId))
    ).length,
  });

  describe('answering', () => {
    it('tells an employee when no survey is open', async () => {
      const employee = await staff();
      const response = await employee.get('/api/climate-surveys/current');
      expect(response.statusCode).toBe(200);
      expect(CurrentClimateSurvey.parse(response.json())).toEqual({
        survey: null,
        answered: false,
      });
    });

    it('shows the open survey to an employee who has not answered it', async () => {
      const cycle = await openCycle();
      const employee = await staff();
      const current = CurrentClimateSurvey.parse(
        (await employee.get('/api/climate-surveys/current')).json(),
      );
      expect(current.answered).toBe(false);
      expect(current.survey?.id).toBe(cycle.id);
      expect(current.survey?.questions.map((question) => question.id)).toEqual(
        cycle.questions.map((question) => question.id),
      );
    });

    it('records the answers once and then reports the survey answered', async () => {
      const cycle = await openCycle();
      const employee = await staff();
      const response = await respond(employee, cycle.id, answers(cycle.questions, undefined, 'Ok'));
      expect(response.statusCode, response.body).toBe(201);
      // The confirmation says what was stored, never who or when.
      expect(response.json()).toStrictEqual({ surveyId: cycle.id, status: 'RECORDED' });
      expect(await stored(cycle.id)).toEqual({ participation: 1, answers: 6 });

      const current = CurrentClimateSurvey.parse(
        (await employee.get('/api/climate-surveys/current')).json(),
      );
      expect(current.answered).toBe(true);
      expect((await respond(employee, cycle.id, answers(cycle.questions))).statusCode).toBe(409);
      expect(await stored(cycle.id)).toEqual({ participation: 1, answers: 6 });
    });

    it('keeps nothing in the answers, the audit trail or the reply that points at the employee', async () => {
      const cycle = await openCycle();
      const employee = await staff();
      await respond(employee, cycle.id, answers(cycle.questions, [1, 2, 3, 4, 5], 'Sem nomes'));

      const rows = await harness.db
        .select()
        .from(climateSurveyAnswer)
        .where(eq(climateSurveyAnswer.surveyId, cycle.id));
      expect(rows).toHaveLength(6);
      for (const row of rows) {
        expect(Object.values(row)).not.toContain(employee.id);
      }
      const [participation] = await harness.db
        .select()
        .from(climateSurveyParticipation)
        .where(eq(climateSurveyParticipation.surveyId, cycle.id));
      expect(participation!.employeeId).toBe(employee.id);
      const actions = (await harness.db.select().from(auditLog)).map((entry) => entry.action);
      expect(actions.sort()).toEqual(['CLIMATE_SURVEY_CREATED', 'CLIMATE_SURVEY_OPENED']);
    });

    it('accepts one of two simultaneous submissions from the same employee', async () => {
      const cycle = await openCycle();
      const employee = await staff();
      const both = await Promise.all([
        respond(employee, cycle.id, answers(cycle.questions, [5, 5, 5, 5, 5])),
        respond(employee, cycle.id, answers(cycle.questions, [1, 1, 1, 1, 1])),
      ]);
      expect(both.map((response) => response.statusCode).sort()).toEqual([201, 409]);
      expect(await stored(cycle.id)).toEqual({ participation: 1, answers: 5 });
    });

    it('rolls back the answers of a submission whose participation fails', async () => {
      const cycle = await openCycle();
      const employee = await staff();
      // Another transaction records the same participation and holds it: the request passes the
      // early check, writes its answers, then waits on the unique key and fails once it commits.
      const response = await requestMeetingAConcurrentEdit(
        harness,
        (tx) =>
          tx.insert(climateSurveyParticipation).values({
            id: randomUUID(),
            version: 0,
            companyId: harness.company.id,
            surveyId: cycle.id,
            employeeId: employee.id!,
          }),
        () => respond(employee, cycle.id, answers(cycle.questions)),
      );
      expect(response.statusCode, response.body).toBe(409);
      expect(await stored(cycle.id)).toEqual({ participation: 1, answers: 0 });
    });

    it('refuses submissions to a draft or a closed cycle and stores nothing', async () => {
      const admin = await staff('ADMIN');
      const draft = await create(admin, 'Rascunho');
      const employee = await staff();
      const [draftQuestion] = await harness.db
        .select()
        .from(climateSurveyQuestion)
        .where(eq(climateSurveyQuestion.surveyId, draft.id));
      const body = { items: [{ questionId: draftQuestion!.id, score: 3 }] };
      expect((await respond(employee, draft.id, body)).statusCode).toBe(409);

      const cycle = await openCycle();
      expect((await cycle.admin.post(`/api/climate-surveys/${cycle.id}/close`)).statusCode).toBe(
        200,
      );
      expect((await respond(employee, cycle.id, answers(cycle.questions))).statusCode).toBe(409);
      expect(await stored(draft.id)).toEqual({ participation: 0, answers: 0 });
      expect(await stored(cycle.id)).toEqual({ participation: 0, answers: 0 });
    });

    it('waits for a close in progress and then refuses the submission', async () => {
      const cycle = await openCycle();
      const employee = await staff();
      const response = await requestMeetingAConcurrentEdit(
        harness,
        (tx) =>
          tx
            .update(climateSurvey)
            .set({ status: 'CLOSED', closedAt: new Date() })
            .where(eq(climateSurvey.id, cycle.id)),
        () => respond(employee, cycle.id, answers(cycle.questions)),
      );
      expect(response.statusCode, response.body).toBe(409);
      expect(await stored(cycle.id)).toEqual({ participation: 0, answers: 0 });
    });

    it('refuses answers that do not match the questions and stores nothing', async () => {
      const cycle = await openCycle();
      const employee = await staff();
      const full = answers(cycle.questions);
      const [first, second] = cycle.questions;
      const text = cycle.questions.find((question) => question.answerType === 'TEXT')!;
      const elsewhere = await insertClimateSurvey(harness.db, {
        companyId: harness.company.id,
        status: 'CLOSED',
      });
      for (const items of [
        full.items.slice(1), // a required question left out
        [...full.items, { questionId: first!.id, score: 4 }], // answered twice
        [...full.items, { questionId: elsewhere.question.id, score: 4 }], // another cycle's
        [{ questionId: first!.id, text: 'cinco' }, ...full.items.slice(1)], // text for a score
        [...full.items, { questionId: text.id, score: 4 }], // score for the text
      ]) {
        const response = await respond(employee, cycle.id, { items });
        expect(response.statusCode, JSON.stringify(items)).toBe(400);
      }
      expect(second).toBeDefined();
      expect(await stored(cycle.id)).toEqual({ participation: 0, answers: 0 });
    });

    it('refuses a score outside 1 to 5 and a text longer than 2000 characters', async () => {
      const cycle = await openCycle();
      const employee = await staff();
      const [first] = cycle.questions;
      const text = cycle.questions.find((question) => question.answerType === 'TEXT')!;
      for (const item of [
        { questionId: first!.id, score: 6 },
        { questionId: first!.id, score: 0 },
        { questionId: first!.id, score: 2.5 },
        { questionId: text.id, text: 'x'.repeat(2001) },
      ]) {
        const response = await respond(employee, cycle.id, { items: [item] });
        expect(response.statusCode, JSON.stringify(item).slice(0, 80)).toBe(400);
      }
      expect(await stored(cycle.id)).toEqual({ participation: 0, answers: 0 });
    });

    it('stores no row for an empty comment', async () => {
      const cycle = await openCycle();
      const employee = await staff();
      const response = await respond(
        employee,
        cycle.id,
        answers(cycle.questions, undefined, '   '),
      );
      expect(response.statusCode, response.body).toBe(201);
      expect(await stored(cycle.id)).toEqual({ participation: 1, answers: 5 });
    });

    it('accepts two different employees answering at once', async () => {
      const cycle = await openCycle();
      const [one, two] = [await staff(), await staff('MANAGER')];
      const both = await Promise.all([
        respond(one, cycle.id, answers(cycle.questions)),
        respond(two, cycle.id, answers(cycle.questions)),
      ]);
      expect(both.map((response) => response.statusCode)).toEqual([201, 201]);
      expect(await stored(cycle.id)).toEqual({ participation: 2, answers: 10 });
    });

    it('refuses consumers', async () => {
      const cycle = await openCycle();
      const consumer = await signInConsumer(harness);
      expect((await consumer.get('/api/climate-surveys/current')).statusCode).toBe(403);
      expect((await respond(consumer, cycle.id, answers(cycle.questions))).statusCode).toBe(403);
      expect(await stored(cycle.id)).toEqual({ participation: 0, answers: 0 });
    });

    it('answers 404 for another company’s cycle', async () => {
      const employee = await staff();
      const elsewhere = await insertCompany(harness.db, 'other-company');
      const { survey, question } = await insertClimateSurvey(harness.db, {
        companyId: elsewhere.id,
      });
      const response = await respond(employee, survey.id, {
        items: [{ questionId: question.id, score: 3 }],
      });
      expect(response.statusCode).toBe(404);
      expect(await stored(survey.id)).toEqual({ participation: 0, answers: 0 });
    });

    it('answers 400 for a cycle id that is not a UUID', async () => {
      const admin = await staff('ADMIN');
      const employee = await staff();
      // A well-formed body, so only the id can be the reason for the 400.
      const body = { items: [{ questionId: randomUUID(), score: 3 }] };
      expect((await respond(employee, 'not-a-uuid', body)).statusCode).toBe(400);
      expect((await admin.post('/api/climate-surveys/not-a-uuid/open')).statusCode).toBe(400);
      expect((await admin.post('/api/climate-surveys/not-a-uuid/close')).statusCode).toBe(400);
      expect((await admin.get('/api/climate-surveys/not-a-uuid/results')).statusCode).toBe(400);
    });
  });

  describe('results', () => {
    /** Each person answers with their own scores (in question order) and optional comment. */
    const answeredBy = async (
      cycle: Awaited<ReturnType<typeof openCycle>>,
      people: { scores: number[]; comment?: string }[],
    ) => {
      const ids: string[] = [];
      for (const person of people) {
        const employee = await staff();
        const response = await respond(
          employee,
          cycle.id,
          answers(cycle.questions, person.scores, person.comment),
        );
        expect(response.statusCode, response.body).toBe(201);
        ids.push(employee.id!);
      }
      return ids;
    };

    const resultsOf = async (as: Browser, surveyId: string) => {
      const response = await as.get(`/api/climate-surveys/${surveyId}/results`);
      expect(response.statusCode, response.body).toBe(200);
      return { body: response.body, results: ClimateSurveyResults.parse(response.json()) };
    };

    const nothing = { sufficient: false, average: null, distribution: null, comments: null };
    const COMMENTS = [
      'Mais café',
      'Comunicação melhor',
      'Ótima equipe',
      'Abrir vagas',
      'Bom ambiente',
    ];
    // Person i scores [s, 6 - s, 3, 3, 3] with s from FIRST.
    const FIRST = [5, 4, 4, 2, 1];
    const people = (count: number, comments = COMMENTS) =>
      FIRST.slice(0, count).map((s, index) => ({
        scores: [s, 6 - s, 3, 3, 3],
        comment: comments[index],
      }));

    it('shows no values while the cycle is a draft or open', async () => {
      const admin = await staff('ADMIN');
      const draft = await create(admin, 'Rascunho');
      const fromDraft = (await resultsOf(admin, draft.id)).results;
      expect(fromDraft.outcome).toBe('NOT_CLOSED');
      expect(fromDraft.minimumRespondents).toBe(5);
      expect(fromDraft.questions).toHaveLength(6);
      for (const question of fromDraft.questions) expect(question).toMatchObject(nothing);

      const cycle = await openCycle();
      await answeredBy(cycle, people(5));
      const fromOpen = (await resultsOf(cycle.admin, cycle.id)).results;
      expect(fromOpen.outcome).toBe('NOT_CLOSED');
      expect(fromOpen.survey.respondents).toBe(5);
      for (const question of fromOpen.questions) expect(question).toMatchObject(nothing);
    });

    it('reports insufficient data for a closed cycle with 4 respondents', async () => {
      const cycle = await openCycle();
      await answeredBy(cycle, people(4));
      await cycle.admin.post(`/api/climate-surveys/${cycle.id}/close`);
      const { results } = await resultsOf(cycle.admin, cycle.id);
      expect(results.outcome).toBe('INSUFFICIENT_DATA');
      expect(results.survey.respondents).toBe(4);
      for (const question of results.questions) expect(question).toMatchObject(nothing);
    });

    it('aggregates a closed cycle with 5 respondents, comments sorted alphabetically', async () => {
      const cycle = await openCycle();
      await answeredBy(cycle, people(5));
      await cycle.admin.post(`/api/climate-surveys/${cycle.id}/close`);
      const { results } = await resultsOf(cycle.admin, cycle.id);
      expect(results.outcome).toBe('AVAILABLE');
      expect(results.survey).toMatchObject({ status: 'CLOSED', respondents: 5 });
      expect(
        results.questions.map((q) => [q.position, q.sufficient, q.average, q.distribution]),
      ).toEqual([
        [1, true, 3.2, [1, 1, 0, 2, 1]],
        [2, true, 2.8, [1, 2, 0, 1, 1]],
        [3, true, 3, [0, 0, 5, 0, 0]],
        [4, true, 3, [0, 0, 5, 0, 0]],
        [5, true, 3, [0, 0, 5, 0, 0]],
        [6, true, null, null],
      ]);
      expect(results.questions[5]!.comments).toEqual([
        'Abrir vagas',
        'Bom ambiente',
        'Comunicação melhor',
        'Mais café',
        'Ótima equipe',
      ]);
    });

    it('hides the comments when fewer than 5 were written', async () => {
      const cycle = await openCycle();
      await answeredBy(cycle, people(5, COMMENTS.slice(0, 4)));
      await cycle.admin.post(`/api/climate-surveys/${cycle.id}/close`);
      const { results } = await resultsOf(cycle.admin, cycle.id);
      expect(results.outcome).toBe('AVAILABLE');
      expect(results.questions[0]).toMatchObject({ sufficient: true, average: 3.2 });
      expect(results.questions[5]).toMatchObject(nothing);
    });

    it('returns nothing that identifies a respondent or an answer', async () => {
      const cycle = await openCycle();
      const respondents = await answeredBy(cycle, people(5));
      await cycle.admin.post(`/api/climate-surveys/${cycle.id}/close`);
      const { body, results } = await resultsOf(cycle.admin, cycle.id);
      const answerIds = (
        await harness.db
          .select({ id: climateSurveyAnswer.id })
          .from(climateSurveyAnswer)
          .where(eq(climateSurveyAnswer.surveyId, cycle.id))
      ).map((row) => row.id);
      for (const id of [...respondents, ...answerIds]) expect(body).not.toContain(id);
      expect(Object.keys(JSON.parse(body) as object).sort()).toEqual(
        ['minimumRespondents', 'outcome', 'questions', 'survey'].sort(),
      );
      for (const question of results.questions) {
        expect(Object.keys(question).sort()).toEqual(
          [
            'answerType',
            'average',
            'comments',
            'distribution',
            'id',
            'position',
            'prompt',
            'sufficient',
          ].sort(),
        );
      }
    });

    it('answers 404 for another company’s cycle and 403 without the permission', async () => {
      const admin = await staff('ADMIN');
      const elsewhere = await insertCompany(harness.db, 'other-company');
      const { survey } = await insertClimateSurvey(harness.db, {
        companyId: elsewhere.id,
        status: 'CLOSED',
      });
      expect((await admin.get(`/api/climate-surveys/${survey.id}/results`)).statusCode).toBe(404);

      const own = await create(admin);
      for (const code of ['MANAGER', 'MEDIATOR'] as const) {
        const other = await staff(code);
        expect((await other.get(`/api/climate-surveys/${own.id}/results`)).statusCode).toBe(403);
      }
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
