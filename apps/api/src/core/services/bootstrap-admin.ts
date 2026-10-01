import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';

import type { Database } from '../../db/client';
import { type Employee, employee, role } from '../../db/schema';
import { normalizeCpf } from '../domain/cpf';

/**
 * Provisions the first administrator.
 *
 * Staff sign in through Gov.br against a row that must already exist, so
 * without this nobody could ever create the first one. The CPF comes from
 * configuration rather than a migration, so no deployment ships with a
 * predictable administrator.
 *
 * This only ever creates. It never raises an existing employee's role, so
 * setting the variable cannot escalate someone already provisioned.
 */
export async function provisionBootstrapAdmin(
  db: Database,
  cpf: string,
  name: string | undefined,
): Promise<Employee | null> {
  const normalizedCpf = normalizeCpf(cpf);
  if (normalizedCpf === null) {
    throw new Error('Bootstrap administrator CPF must be 11 digits');
  }
  const [existing] = await db.select().from(employee).where(eq(employee.cpf, normalizedCpf));
  if (existing) {
    return null;
  }
  const [admin] = await db.select().from(role).where(eq(role.code, 'ADMIN'));
  if (!admin) {
    throw new Error('Seeded ADMIN role is missing; check the role seed migration');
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
      enabled: true,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({ target: employee.cpf })
    .returning();
  return created ?? null;
}
