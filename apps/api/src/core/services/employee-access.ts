import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '../../db/client';
import { type Employee, type Role, employee, role } from '../../db/schema';
import { normalizeCpf } from '../domain/cpf';
import { ConflictError } from '../errors';

/**
 * Resolves a federated Gov.br login onto a provisioned employee.
 *
 * Gov.br proves who someone is; it grants nothing. Any citizen can hold an
 * account there, so a login only succeeds when an employee row already exists
 * for the verified CPF. Nothing here creates an employee.
 */
export class EmployeeAccess {
  constructor(private readonly db: Database) {}

  /**
   * Finds the employee a Gov.br login belongs to, binding the subject on first
   * use so later logins no longer depend on the CPF claim being present.
   *
   * Returns null when no enabled row is provisioned for the CPF, which is the
   * normal case for a citizen who is not staff.
   */
  async resolveGovLogin(cpf: string | null, govSub: string | null): Promise<Employee | null> {
    const normalizedCpf = normalizeCpf(cpf);
    const found =
      (govSub !== null ? await this.findOne(eq(employee.govSub, govSub)) : undefined) ??
      (normalizedCpf !== null ? await this.findOne(eq(employee.cpf, normalizedCpf)) : undefined);
    if (!found?.enabled) {
      return null;
    }
    if (govSub === null || found.govSub === govSub) {
      return found;
    }
    const [bound] = await this.db
      .update(employee)
      .set({ govSub, updatedAt: new Date(), version: sql`${employee.version} + 1` })
      .where(and(eq(employee.id, found.id), eq(employee.version, found.version)))
      .returning();
    if (!bound) {
      throw new ConflictError('The employee changed while signing in; try again');
    }
    return bound;
  }

  async findRole(roleId: string): Promise<Role | null> {
    const [found] = await this.db.select().from(role).where(eq(role.id, roleId));
    return found ?? null;
  }

  private async findOne(condition: ReturnType<typeof eq>): Promise<Employee | undefined> {
    const [found] = await this.db.select().from(employee).where(condition);
    return found;
  }
}
