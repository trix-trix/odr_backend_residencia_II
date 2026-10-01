import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '../../db';
import { type Employee, employee, role } from '../../db/schema';

/** The eleven digits of a CPF, or null; formatting never blocks a match. */
export function normalizeCpf(cpf: string | null | undefined): string | null {
  const digits = cpf?.replace(/\D/g, '') ?? '';
  return digits.length === 11 ? digits : null;
}

/**
 * Gov.br proves who someone is and grants nothing, so a login only reaches an
 * employee row that already exists for the CPF. The Gov.br subject is bound on
 * first login, so later logins do not depend on the CPF claim.
 */
export async function resolveGovLogin(
  db: Database,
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

export async function findRole(db: Database, roleId: string) {
  const [found] = await db.select().from(role).where(eq(role.id, roleId));
  return found ?? null;
}

/**
 * Staff rows must exist before a Gov.br login can match one, so the first
 * administrator comes from configuration. Only ever creates: it never raises
 * an existing employee's role.
 */
export async function provisionBootstrapAdmin(db: Database, cpf: string, name?: string) {
  const normalizedCpf = normalizeCpf(cpf);
  if (normalizedCpf === null) {
    throw new Error('BOOTSTRAP_ADMIN_CPF must be 11 digits');
  }
  const [admin] = await db.select().from(role).where(eq(role.code, 'ADMIN'));
  if (!admin) {
    throw new Error('The seeded ADMIN role is missing');
  }
  const now = new Date();
  const [created] = await db
    .insert(employee)
    .values({
      id: randomUUID(),
      version: 0,
      name: name?.trim() || 'Administrador',
      cpf: normalizedCpf,
      roleId: admin.id,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({ target: employee.cpf })
    .returning();
  return created ?? null;
}
