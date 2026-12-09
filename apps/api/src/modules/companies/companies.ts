import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import { type CompanyResponse, type CompanySignupRequest, RoleCode } from '@residencia/contracts';
import { eq, and } from 'drizzle-orm';

import { type Database, type Executor, isUniqueViolation } from '../../db';
import { type Company, type Role, company, employee, role } from '../../db/schema';
import { hashPassword } from '../auth/password';
import { SEEDED_ROLES, seededMask } from '../permissions/permissions';

// Companies are looked up before any company is known, so these run as the
// connecting user, outside row-level security (`company` has none).

/** An enabled company by its slug: what X-Company and the Gov.br start name. */
export async function findCompanyBySlug(db: Database, slug: string): Promise<Company | null> {
  const [found] = await db
    .select()
    .from(company)
    .where(and(eq(company.slug, slug), eq(company.enabled, true)));
  return found ?? null;
}

export async function findCompanyById(db: Database, id: string): Promise<Company | null> {
  const [found] = await db
    .select()
    .from(company)
    .where(and(eq(company.id, id), eq(company.enabled, true)));
  return found ?? null;
}

export const toCompanyResponse = (found: Company): CompanyResponse => ({
  id: found.id,
  slug: found.slug,
  legalName: found.legalName,
  tradeName: found.tradeName,
  cpfCnpj: found.cpfCnpj,
  enabled: found.enabled,
  createdAt: found.createdAt.toISOString(),
});

/** The three seeded roles, with their factory permissions, for a new company. */
export async function seedRoles(tx: Executor, companyId: string): Promise<Record<RoleCode, Role>> {
  const now = new Date();
  const created = await tx
    .insert(role)
    .values(
      RoleCode.options.map((code) => ({
        id: randomUUID(),
        version: 0,
        companyId,
        code,
        name: SEEDED_ROLES[code].name,
        description: SEEDED_ROLES[code].description,
        permissionMask: seededMask(code),
        scope: SEEDED_ROLES[code].scope,
        systemRole: true,
        createdAt: now,
        updatedAt: now,
      })),
    )
    .returning();
  const byCode = (code: RoleCode) => {
    const found = created.find((row) => row.code === code);
    if (!found) {
      throw new Error(`Seeding did not create the ${code} role`);
    }
    return found;
  };
  return { MEDIATOR: byCode('MEDIATOR'), MANAGER: byCode('MANAGER'), ADMIN: byCode('ADMIN') };
}

/**
 * Self-service signup: the company, its seeded roles and its first
 * administrator, together or not at all. The administrator signs in with their
 * CPF and the password chosen here. The CPF/CNPJ is not unique on purpose: see
 * TODO.md.
 */
export async function createCompany(db: Database, input: CompanySignupRequest): Promise<Company> {
  const now = new Date();
  const companyId = randomUUID();
  // Hashed before the transaction opens, so its cost is not spent holding a connection.
  const passwordHash = await hashPassword(input.admin.password);
  try {
    return await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(company)
        .values({
          id: companyId,
          version: 0,
          slug: input.slug,
          legalName: input.legalName,
          tradeName: input.tradeName,
          cpfCnpj: input.cpfCnpj,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      if (!created) {
        throw new Error('Company insert returned no row');
      }
      const roles = await seedRoles(tx, companyId);
      await tx.insert(employee).values({
        id: randomUUID(),
        version: 0,
        companyId,
        name: input.admin.name,
        cpf: input.admin.cpf,
        passwordHash,
        roleId: roles.ADMIN.id,
        createdAt: now,
        updatedAt: now,
      });
      return created;
    });
  } catch (error) {
    // Also settles two signups for one slug racing each other.
    if (isUniqueViolation(error, 'company_slug_unique')) {
      throw httpErrors.conflict('A company with this address already exists');
    }
    throw error;
  }
}
