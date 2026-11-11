import { Writable } from 'node:stream';

import { DrizzleQueryError } from 'drizzle-orm/errors';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import errors from '../../src/plugins/errors';

const SECRET = '52998224725';

/** What node-postgres raises for a unique violation: it quotes the key in `detail`. */
function driverError() {
  return Object.assign(
    new Error(`duplicate key value violates unique constraint "employee_cpf_unique"`),
    {
      name: 'error',
      severity: 'ERROR',
      code: '23505',
      detail: `Key (company_id, cpf)=(c0ffee00, ${SECRET}) already exists.`,
      schema: 'public',
      table: 'employee',
      constraint: 'employee_cpf_unique',
      where: `while inserting ${SECRET}`,
    },
  );
}

describe('the error plugin', () => {
  const apps: FastifyInstance[] = [];
  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  async function logsFor(thrown: () => Error) {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk: Buffer, _encoding, done) {
        lines.push(chunk.toString());
        done();
      },
    });
    const app = Fastify({ logger: { level: 'info', stream } });
    apps.push(app);
    await app.register(errors);
    app.get('/boom', () => {
      throw thrown();
    });
    const response = await app.inject({ method: 'GET', url: '/boom' });
    return { lines, response };
  }

  const query = () =>
    new DrizzleQueryError(
      'insert into "employee" ("cpf", "name") values ($1, $2)',
      [SECRET, 'Ana'],
      driverError(),
    );

  it('keeps bound parameters out of the log when a query fails', async () => {
    const { lines, response } = await logsFor(query);
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain(SECRET);

    const output = lines.join('');
    expect(output).not.toContain(SECRET);
    expect(output).not.toContain('Ana');
    expect(output).not.toContain('values ($1');
    expect(output).not.toContain('Failed query');

    const entry = lines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .find((line) => line['msg'] === 'Unhandled error');
    expect(entry?.['err']).toMatchObject({
      message: 'Database query failed (SQLSTATE 23505)',
      code: '23505',
      constraint: 'employee_cpf_unique',
      table: 'employee',
      schema: 'public',
    });
    // The frames stay, for finding the caller.
    expect(String((entry?.['err'] as { stack?: string }).stack)).toContain('errors.test');
  });

  it('does the same for an error that wraps a failed query', async () => {
    const { lines } = await logsFor(
      () => new Error('could not create the employee', { cause: query() }),
    );
    const output = lines.join('');
    expect(output).not.toContain(SECRET);
    expect(output).toContain('employee_cpf_unique');
  });

  it('does the same for a driver error that was not wrapped', async () => {
    const { lines } = await logsFor(driverError);
    const output = lines.join('');
    expect(output).not.toContain(SECRET);
    expect(output).toContain('"code":"23505"');
  });

  it('logs a failed query without a PostgreSQL error, such as a lost connection', async () => {
    const { lines } = await logsFor(
      () =>
        new DrizzleQueryError(
          'select $1',
          [SECRET],
          Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
        ),
    );
    const output = lines.join('');
    expect(output).not.toContain(SECRET);
    expect(output).toContain('Database query failed');
  });

  it('still logs other errors whole', async () => {
    const { lines, response } = await logsFor(() => new TypeError('not a database problem'));
    expect(response.statusCode).toBe(500);
    expect(lines.join('')).toContain('not a database problem');
  });

  it('does not log a 4xx at all', async () => {
    const { lines, response } = await logsFor(() =>
      Object.assign(new Error('nope'), { statusCode: 404 }),
    );
    expect(response.statusCode).toBe(404);
    expect(lines.join('')).not.toContain('Unhandled error');
  });
});
