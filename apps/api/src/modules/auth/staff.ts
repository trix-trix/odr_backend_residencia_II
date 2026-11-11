import { httpErrors } from '@fastify/sensible';
import { and, eq, sql } from 'drizzle-orm';

import type { Executor } from '../../db';
import { type Employee, employee, role } from '../../db/schema';

/** The eleven digits of a CPF, or null; formatting never blocks a match. */
export function normalizeCpf(cpf: string | null | undefined): string | null {
  const digits = cpf?.replace(/\D/g, '') ?? '';
  return digits.length === 11 ? digits : null;
}

/**
 * Gov.br proves who someone is and grants nothing, so a login only reaches an
 * employee row that already exists for the CPF. The Gov.br subject is bound on
 * first login, so later logins do not depend on the CPF claim. Runs inside
 * withCompany, so it only ever sees the company the login began for.
 */
export async function resolveGovLogin(
  db: Executor,
  cpf: string | null,
  govSub: string | null,
): Promise<Employee | null> {
  const normalizedCpf = normalizeCpf(cpf);
  const findBy = async (condition: ReturnType<typeof eq>) =>
    (await db.select().from(employee).where(condition))[0];
  const found =
    (govSub !== null ? await findBy(eq(employee.govSub, govSub)) : undefined) ??
    (normalizedCpf !== null ? await findBy(eq(employee.cpf, normalizedCpf)) : undefined);

  if (!found?.enabled) {
    return null;
  }
  if (govSub === null || found.govSub === govSub) {
    return found;
  }
  // Found by CPF but already bound to another Gov.br account: refuse rather than hand the row over.
  if (found.govSub !== null) {
    return null;
  }
  const [bound] = await db
    .update(employee)
    .set({ govSub, updatedAt: new Date(), version: sql`${employee.version} + 1` })
    .where(and(eq(employee.id, found.id), eq(employee.version, found.version)))
    .returning();
  if (!bound) {
    throw httpErrors.conflict('The employee changed while signing in; try again');
  }
  return bound;
}

export async function findRole(db: Executor, roleId: string) {
  const [found] = await db.select().from(role).where(eq(role.id, roleId));
  return found ?? null;
}
