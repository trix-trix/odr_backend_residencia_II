import { randomUUID } from 'node:crypto';

import type { RoleCode, TicketPriority } from '@residencia/contracts';
import { and, eq } from 'drizzle-orm';

import { createCompany } from '../modules/companies/companies';
import { SEEDED_ROLES } from '../modules/permissions/permissions';
import { type Database, withCompany } from './index';
import { category, company, employee, role, sector } from './schema';

// Data for demonstrations and local development. The CPFs pass the check digits but belong to
// no one in particular; they are public, so this never runs where real staff exist.

export const DEMO_COMPANY = {
  slug: 'demo-residencia',
  legalName: 'Demo Residência Ltda',
  tradeName: 'Demo Residência',
  cpfCnpj: '11222333000181',
} as const;

const SECTORS = [
  { name: 'Atendimento', description: 'Primeiro contato e dúvidas gerais dos consumidores.' },
  { name: 'Financeiro', description: 'Cobranças, estornos e reembolsos.' },
] as const;

type SectorName = (typeof SECTORS)[number]['name'];

const CATEGORIES: readonly {
  name: string;
  description: string;
  sector: SectorName;
  priority: TicketPriority;
}[] = [
  {
    name: 'Cobrança indevida',
    description: 'Valor cobrado que o consumidor não reconhece ou já pagou.',
    sector: 'Financeiro',
    priority: 'HIGH',
  },
  {
    name: 'Produto com defeito',
    description: 'Produto entregue com defeito ou que deixou de funcionar.',
    sector: 'Atendimento',
    priority: 'MEDIUM',
  },
  {
    name: 'Atraso na entrega',
    description: 'Pedido que não chegou no prazo combinado.',
    sector: 'Atendimento',
    priority: 'MEDIUM',
  },
  {
    name: 'Atendimento',
    description: 'Problemas com o atendimento recebido: demora, má orientação ou falta de retorno.',
    sector: 'Atendimento',
    priority: 'LOW',
  },
  {
    name: 'Cancelamento',
    description: 'Dificuldade para cancelar um contrato, assinatura ou pedido.',
    sector: 'Financeiro',
    priority: 'MEDIUM',
  },
];

const DEMO_ADMIN = { name: 'Administrador Demo', cpf: '11144477735' } as const;

export const DEMO_STAFF: readonly {
  name: string;
  cpf: string;
  code: RoleCode;
  sector: SectorName | null;
}[] = [
  { ...DEMO_ADMIN, code: 'ADMIN', sector: null },
  { name: 'Gerente Demo', cpf: '12345678909', code: 'MANAGER', sector: 'Atendimento' },
  { name: 'Mediador Demo Um', cpf: '39053344705', code: 'MEDIATOR', sector: 'Atendimento' },
  { name: 'Mediador Demo Dois', cpf: '16899535009', code: 'MEDIATOR', sector: 'Financeiro' },
];

export interface DemoSeedResult {
  companyId: string;
  companyCreated: boolean;
  sectorsCreated: number;
  categoriesCreated: number;
  staffCreated: number;
  /** What the database holds for each demo CPF, which may differ if the row already existed. */
  staff: { name: string; roleName: string; cpf: string; existing: boolean }[];
}

/**
 * Makes sure the demo company and its data exist, adding only what is missing: an existing
 * company, sector, category or employee is left exactly as it is. Safe to run repeatedly.
 */
export async function seedDemo(db: Database): Promise<DemoSeedResult> {
  // Owner access, like signup: there is no company yet to scope a transaction to.
  const [existing] = await db.select().from(company).where(eq(company.slug, DEMO_COMPANY.slug));
  const companyCreated = !existing;
  const { id: companyId } =
    existing ??
    (await createCompany(db, {
      ...DEMO_COMPANY,
      admin: { name: DEMO_ADMIN.name, cpf: DEMO_ADMIN.cpf },
    }));

  return withCompany(db, companyId, async (tx) => {
    const now = new Date();
    const timestamps = { createdAt: now, updatedAt: now };

    const createdSectors = await tx
      .insert(sector)
      .values(
        SECTORS.map((row) => ({
          id: randomUUID(),
          version: 0,
          companyId,
          name: row.name,
          description: row.description,
          ...timestamps,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: sector.id });
    const sectorIds = new Map(
      (await tx.select({ id: sector.id, name: sector.name }).from(sector)).map((row) => [
        row.name,
        row.id,
      ]),
    );

    const createdCategories = await tx
      .insert(category)
      .values(
        CATEGORIES.map((row) => ({
          id: randomUUID(),
          version: 0,
          companyId,
          name: row.name,
          description: row.description,
          defaultSectorId: sectorIds.get(row.sector) ?? null,
          defaultPriority: row.priority,
          ...timestamps,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: category.id });

    const roles = new Map(
      (await tx.select().from(role)).flatMap((row) => (row.code ? [[row.code, row] as const] : [])),
    );
    let staffCreated = 0;
    const staff: DemoSeedResult['staff'] = [];
    for (const wanted of DEMO_STAFF) {
      const seededRole = roles.get(wanted.code);
      if (!seededRole) {
        throw new Error(`Company ${DEMO_COMPANY.slug} has no ${wanted.code} role`);
      }
      const [inserted] = await tx
        .insert(employee)
        .values({
          id: randomUUID(),
          version: 0,
          companyId,
          name: wanted.name,
          cpf: wanted.cpf,
          roleId: seededRole.id,
          sectorId: wanted.sector ? (sectorIds.get(wanted.sector) ?? null) : null,
          ...timestamps,
        })
        .onConflictDoNothing()
        .returning({ id: employee.id });
      const [stored] = await tx
        .select({ name: employee.name, roleName: role.name, id: employee.id })
        .from(employee)
        .innerJoin(role, and(eq(role.companyId, employee.companyId), eq(role.id, employee.roleId)))
        .where(eq(employee.cpf, wanted.cpf));
      // Signup creates the first administrator with the company, so it is new in that case too.
      const createdNow = Boolean(inserted) || (companyCreated && wanted.code === 'ADMIN');
      staffCreated += createdNow ? 1 : 0;
      staff.push({
        name: stored?.name ?? wanted.name,
        roleName: stored?.roleName ?? SEEDED_ROLES[wanted.code].name,
        cpf: wanted.cpf,
        existing: !createdNow,
      });
    }

    return {
      companyId,
      companyCreated,
      sectorsCreated: createdSectors.length,
      categoriesCreated: createdCategories.length,
      staffCreated,
      staff,
    };
  });
}
