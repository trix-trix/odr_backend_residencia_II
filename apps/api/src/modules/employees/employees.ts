import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import type {
  CreateEmployeeRequest,
  EmployeeListQuery,
  EmployeePage,
  EmployeeResponse,
  SetEmployeePasswordRequest,
  UpdateEmployeeRequest,
} from '@residencia/contracts';
import { and, asc, count, eq, ilike, or, sql } from 'drizzle-orm';

import type { Executor, Transaction } from '../../db';
import { escapeLike } from '../../lib/like';
import { employee, role, sector } from '../../db/schema';
import { assertAdministratorRemains, lockAdministrators } from '../permissions/lockout';
import { assertExpectedVersion, versionConflict } from '../../lib/expected-version';
import { hashPassword } from '../auth/password';

const selection = { employee, roleName: role.name, sectorName: sector.name };

function queryEmployees(tx: Executor) {
  return tx
    .select(selection)
    .from(employee)
    .innerJoin(role, eq(role.id, employee.roleId))
    .leftJoin(sector, eq(sector.id, employee.sectorId));
}

type Row = Awaited<ReturnType<typeof queryEmployees>>[number];

const employeeChanged = 'The employee changed meanwhile; reload and try again';

// Never the CPF or the Gov.br subject.
const toResponse = (row: Row): EmployeeResponse => ({
  id: row.employee.id,
  name: row.employee.name,
  email: row.employee.email,
  roleId: row.employee.roleId,
  roleName: row.roleName,
  sectorId: row.employee.sectorId,
  sectorName: row.sectorName,
  enabled: row.employee.enabled,
  createdAt: row.employee.createdAt.toISOString(),
  version: row.employee.version,
});

async function readEmployee(tx: Executor, id: string): Promise<EmployeeResponse> {
  const [row] = await queryEmployees(tx).where(eq(employee.id, id));
  if (!row) {
    throw httpErrors.notFound('Employee not found');
  }
  return toResponse(row);
}

// References in a body are a client error (400), not a missing resource (404): the route itself
// exists. Looked up under row-level security, so another company's id is simply not found.
async function requireRole(tx: Executor, roleId: string) {
  const [found] = await tx.select({ id: role.id }).from(role).where(eq(role.id, roleId));
  if (!found) {
    throw httpErrors.badRequest('Role does not exist');
  }
}

async function requireSector(tx: Executor, sectorId: string) {
  const [found] = await tx.select({ id: sector.id }).from(sector).where(eq(sector.id, sectorId));
  if (!found) {
    throw httpErrors.badRequest('Sector does not exist');
  }
}

// The column is checked to be normalised.
const normalizeEmail = (email: string) => email.trim().toLowerCase();

export async function listEmployees(tx: Executor, query: EmployeeListQuery): Promise<EmployeePage> {
  const pattern = query.q ? `%${escapeLike(query.q)}%` : null;
  const where = and(
    query.roleId ? eq(employee.roleId, query.roleId) : undefined,
    query.sectorId ? eq(employee.sectorId, query.sectorId) : undefined,
    query.enabled === undefined ? undefined : eq(employee.enabled, query.enabled),
    // Name or email, never the CPF, which the admin surface does not reveal.
    pattern ? or(ilike(employee.name, pattern), ilike(employee.email, pattern)) : undefined,
  );
  const [counted] = await tx.select({ value: count() }).from(employee).where(where);
  const total = counted?.value ?? 0;
  const rows = await queryEmployees(tx)
    .where(where)
    .orderBy(asc(employee.name), asc(employee.id))
    .limit(query.pageSize)
    .offset((query.page - 1) * query.pageSize);
  return {
    data: rows.map(toResponse),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize),
    },
  };
}

export async function listAssignees(
  tx: Executor,
  account: { scope: string; sectorId?: string | null },
): Promise<{ id: string; name: string; sectorId: string | null; sectorName: string | null }[]> {
  try {
    const where = and(
      eq(employee.enabled, true),
      account.scope !== 'INSTALLATION' && account.sectorId
        ? eq(employee.sectorId, account.sectorId)
        : undefined,
    );
    const rows = await queryEmployees(tx)
      .where(where)
      .orderBy(asc(employee.name), asc(employee.id));
    return rows.map((row) => ({
      id: row.employee.id,
      name: row.employee.name,
      sectorId: row.employee.sectorId,
      sectorName: row.sectorName ?? null,
    }));
  } catch (err) {
    console.error('Error in listAssignees:', err);
    throw err;
  }
}

/**
 * Creating the row is what provisions staff access: the employee signs in with their CPF and the
 * initial password the administrator chose (or through Gov.br, which binds on first login).
 */
export async function createEmployee(
  tx: Transaction,
  companyId: string,
  input: CreateEmployeeRequest,
): Promise<EmployeeResponse> {
  await requireRole(tx, input.roleId);
  if (input.sectorId) {
    await requireSector(tx, input.sectorId);
  }
  const now = new Date();
  const id = randomUUID();
  await tx.insert(employee).values({
    id,
    version: 0,
    companyId,
    name: input.name,
    cpf: input.cpf,
    passwordHash: await hashPassword(input.password),
    email: input.email ? normalizeEmail(input.email) : null,
    roleId: input.roleId,
    sectorId: input.sectorId ?? null,
    enabled: true,
    createdAt: now,
    updatedAt: now,
  });
  return readEmployee(tx, id);
}

export async function updateEmployee(
  tx: Transaction,
  companyId: string,
  id: string,
  patch: UpdateEmployeeRequest,
): Promise<EmployeeResponse> {
  // Disabling and changing role are the two ways an update can remove an administrator.
  const mayRemoveAdministrator = patch.enabled === false || patch.roleId !== undefined;
  if (mayRemoveAdministrator) {
    await lockAdministrators(tx, companyId);
  }
  const [current] = await tx.select().from(employee).where(eq(employee.id, id));
  if (!current) {
    throw httpErrors.notFound('Employee not found');
  }
  assertExpectedVersion(patch.version, current.version, employeeChanged);
  if (patch.roleId !== undefined) {
    await requireRole(tx, patch.roleId);
  }
  if (patch.sectorId) {
    await requireSector(tx, patch.sectorId);
  }
  const [updated] = await tx
    .update(employee)
    .set({
      name: patch.name,
      email: patch.email === undefined ? undefined : patch.email && normalizeEmail(patch.email),
      roleId: patch.roleId,
      sectorId: patch.sectorId,
      enabled: patch.enabled,
      updatedAt: new Date(),
      version: sql`${employee.version} + 1`,
    })
    .where(and(eq(employee.id, id), eq(employee.version, current.version)))
    .returning({ id: employee.id });
  if (!updated) {
    throw versionConflict(employeeChanged);
  }
  if (mayRemoveAdministrator) {
    await assertAdministratorRemains(tx, companyId);
  }
  return readEmployee(tx, id);
}

/**
 * An administrator replaces an employee's password, for a new hand-over or a forgotten one. Raising
 * the session generation ends every session the employee holds, so whoever knew the old password
 * is out. Cannot remove an administrator, so it takes no lockout lock.
 */
export async function setEmployeePassword(
  tx: Transaction,
  id: string,
  input: SetEmployeePasswordRequest,
): Promise<EmployeeResponse> {
  const [current] = await tx
    .select({ version: employee.version })
    .from(employee)
    .where(eq(employee.id, id));
  if (!current) {
    throw httpErrors.notFound('Employee not found');
  }
  assertExpectedVersion(input.version, current.version, employeeChanged);
  const [updated] = await tx
    .update(employee)
    .set({
      passwordHash: await hashPassword(input.password),
      sessionGeneration: sql`${employee.sessionGeneration} + 1`,
      updatedAt: new Date(),
      version: sql`${employee.version} + 1`,
    })
    .where(and(eq(employee.id, id), eq(employee.version, current.version)))
    .returning({ id: employee.id });
  if (!updated) {
    throw versionConflict(employeeChanged);
  }
  return readEmployee(tx, id);
}
