import { randomUUID } from 'node:crypto';

import {
  AdminCompanyBrandingResponse,
  type CompanyBranding,
  PublicCompanyBrandingResponse,
  UpdateCompanyBrandingRequest,
} from '@residencia/contracts';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { type Executor, isUniqueViolation, withCompany } from '../../db';
import { type Company, type CompanyBrandingRow, companyBranding } from '../../db/schema';
import { companyOf } from '../../plugins/company';
import { versionConflict } from '../../lib/expected-version';

const adminAccess = { permission: 'INSTALLATION_CONFIGURE' } as const;

const changedMeanwhile = () =>
  versionConflict('Company branding changed meanwhile; reload and try again');

async function readBranding(tx: Executor): Promise<CompanyBrandingRow | undefined> {
  const [row] = await tx.select().from(companyBranding);
  return row;
}

function brandingFields(row: CompanyBrandingRow | undefined): CompanyBranding {
  return {
    logoUrl: row?.logoUrl ?? null,
    primaryColor: row?.primaryColor ?? null,
    secondaryColor: row?.secondaryColor ?? null,
    backgroundColor: row?.backgroundColor ?? null,
    termsOfUse: row?.termsOfUse ?? null,
    supportChannels: row?.supportChannels ?? null,
  };
}

function toAdminResponse(
  current: Company,
  row: CompanyBrandingRow | undefined,
): AdminCompanyBrandingResponse {
  return {
    ...brandingFields(row),
    companyId: current.id,
    slug: current.slug,
    legalName: current.legalName,
    tradeName: current.tradeName,
    cpfCnpj: current.cpfCnpj,
    updatedAt: row?.updatedAt.toISOString() ?? null,
    version: row?.version ?? null,
  };
}

/** Creates the company's branding row on the first edit; an omitted field is kept, `null` clears. */
async function saveBranding(
  tx: Executor,
  companyId: string,
  patch: UpdateCompanyBrandingRequest,
): Promise<CompanyBrandingRow> {
  const existing = await readBranding(tx);
  if (patch.version !== undefined && patch.version !== (existing?.version ?? null)) {
    throw changedMeanwhile();
  }
  const now = new Date();
  if (!existing) {
    const [created] = await tx
      .insert(companyBranding)
      .values({
        id: randomUUID(),
        version: 0,
        companyId,
        logoUrl: patch.logoUrl ?? null,
        primaryColor: patch.primaryColor ?? null,
        secondaryColor: patch.secondaryColor ?? null,
        backgroundColor: patch.backgroundColor ?? null,
        termsOfUse: patch.termsOfUse ?? null,
        supportChannels: patch.supportChannels ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    if (!created) {
      throw new Error('Company branding insert returned no row');
    }
    return created;
  }
  // Drizzle leaves a column alone when its value is undefined, which is what an omitted field is.
  const [updated] = await tx
    .update(companyBranding)
    .set({
      logoUrl: patch.logoUrl,
      primaryColor: patch.primaryColor,
      secondaryColor: patch.secondaryColor,
      backgroundColor: patch.backgroundColor,
      termsOfUse: patch.termsOfUse,
      supportChannels: patch.supportChannels,
      updatedAt: now,
      version: sql`${companyBranding.version} + 1`,
    })
    .where(and(eq(companyBranding.id, existing.id), eq(companyBranding.version, existing.version)))
    .returning();
  if (!updated) {
    throw changedMeanwhile();
  }
  return updated;
}

export const companyBrandingRoutes: FastifyPluginAsyncZod = async (app) => {
  // Public so the sign-in and complaint pages can be themed before anyone signs in; the company
  // still comes from X-Company, and only what a visitor may see is returned.
  app.get(
    '/api/company/branding',
    {
      config: { access: 'public' },
      schema: { response: { 200: PublicCompanyBrandingResponse } },
    },
    async (request) => {
      const current = companyOf(request);
      const row = await withCompany(app.db, current.id, readBranding);
      return { ...brandingFields(row), slug: current.slug, tradeName: current.tradeName };
    },
  );

  app.get(
    '/api/admin/branding',
    {
      config: { access: adminAccess },
      schema: { response: { 200: AdminCompanyBrandingResponse } },
    },
    async (request) => {
      const current = companyOf(request);
      const row = await withCompany(app.db, current.id, readBranding);
      return toAdminResponse(current, row);
    },
  );

  app.patch(
    '/api/admin/branding',
    {
      config: { access: adminAccess },
      schema: {
        body: UpdateCompanyBrandingRequest,
        response: { 200: AdminCompanyBrandingResponse },
      },
    },
    async (request) => {
      const current = companyOf(request);
      try {
        const row = await withCompany(app.db, current.id, (tx) =>
          saveBranding(tx, current.id, request.body),
        );
        return toAdminResponse(current, row);
      } catch (error) {
        // Two first edits racing: the loser's insert hits the one-row-per-company unique.
        if (isUniqueViolation(error, 'company_branding_company_unique')) {
          throw changedMeanwhile();
        }
        throw error;
      }
    },
  );
};
