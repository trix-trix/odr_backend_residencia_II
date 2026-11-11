import type { RoleCode } from '@residencia/contracts';
import { sql } from 'drizzle-orm';
import type { LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';

import type { Transaction } from '../../src/db';
import { insertEmployee } from './fixtures';
import type { Browser, Harness } from './harness';

/** A CPF whose check digits hold, from any nine digits. */
export function validCpf(base: string): string {
  const digits = base.split('').map(Number);
  const digit = (length: number) => {
    const sum = digits
      .slice(0, length)
      .reduce((total, value, index) => total + value * (length + 1 - index), 0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  digits.push(digit(9));
  digits.push(digit(10));
  return digits.join('');
}

export const patch = (from: Browser, url: string, payload: object) =>
  from.send({ method: 'PATCH', url, payload }, true);
export const put = (from: Browser, url: string, payload: object) =>
  from.send({ method: 'PUT', url, payload }, true);

/** A signed-in staff browser: an employee of a seeded role, through the test-only login. */
export async function signInStaff(
  harness: Harness,
  code: RoleCode,
  cpf: string,
  sectorId: string | null = null,
) {
  const employee = await insertEmployee(harness.db, {
    companyId: harness.company.id,
    cpf,
    code,
    sectorId,
  });
  return signInEmployee(harness, employee.id);
}

export async function signInEmployee(harness: Harness, employeeId: string) {
  const browser = harness.browser();
  expect((await browser.get(`/__test/sign-in/employee/${employeeId}`)).statusCode).toBe(204);
  await browser.csrf();
  browser.id = employeeId;
  return browser;
}

export async function signInConsumer(harness: Harness) {
  const browser = harness.browser();
  await browser.csrf();
  expect((await browser.post('/api/auth/anonymous')).statusCode).toBe(201);
  await browser.csrf();
  return browser;
}

/**
 * Makes a request meet a row that changed after it read it: another transaction updates the row
 * and holds its lock, the request is sent, and the other transaction commits once the request
 * is waiting on that lock. The request's version-matched UPDATE then finds the row changed.
 */
export async function requestMeetingAConcurrentEdit(
  harness: Harness,
  edit: (tx: Transaction) => Promise<unknown>,
  request: () => Promise<LightMyRequestResponse>,
): Promise<LightMyRequestResponse> {
  let pending: Promise<LightMyRequestResponse> | undefined;
  await harness.db.transaction(async (tx) => {
    await edit(tx);
    pending = request();
    for (let attempt = 0; attempt < 200; attempt++) {
      const waiting = await harness.db.execute(
        sql`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      if (waiting.rows.length > 0) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error('The request never waited on the row lock');
  });
  if (!pending) {
    throw new Error('No request was sent');
  }
  return pending;
}
