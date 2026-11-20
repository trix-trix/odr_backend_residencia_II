import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';

import type { Database } from '../../db';
import { installationConfig, type InstallationConfig } from '../../db/schema';

export type UpdateInstallationConfigInput = Partial<
  Omit<InstallationConfig, 'id' | 'version' | 'createdAt' | 'updatedAt'>
>;

/**
 * Consulta publica da Identidade Visual e Termos de Uso (pre-login)
 */
export async function getPublicConfig(db: Database) {
  const [config] = await db
    .select({
      tradeName: installationConfig.tradeName,
      logoUrl: installationConfig.logoUrl,
      primaryColor: installationConfig.primaryColor,
      secondaryColor: installationConfig.secondaryColor,
      backgroundColor: installationConfig.backgroundColor,
      termsOfUse: installationConfig.termsOfUse,
      supportChannels: installationConfig.supportChannels,
    })
    .from(installationConfig)
    .limit(1);

  return config ?? null;
}

/**
 * Consulta administrativa completa dos dados da instalacao
 */
export async function getFullConfig(db: Database) {
  const [config] = await db.select().from(installationConfig).limit(1);
  return config ?? null;
}

/**
 * Atualizacao/Parametrizacao dos dados da instalacao (Linha Unica)
 */
export async function updateConfig(db: Database, data: UpdateInstallationConfigInput) {
  const existing = await getFullConfig(db);

  if (!existing) {
    const now = new Date();
    const [newConfig] = await db
      .insert(installationConfig)
      .values({
        id: randomUUID(),
        version: 1,
        legalName: data.legalName ?? 'Empresa Titular',
        tradeName: data.tradeName ?? 'Nome Fantasia',
        cpfCnpj: data.cpfCnpj ?? '00000000000000',
        logoUrl: data.logoUrl,
        primaryColor: data.primaryColor ?? '#000000',
        secondaryColor: data.secondaryColor ?? '#ffffff',
        backgroundColor: data.backgroundColor ?? '#f4f4f5',
        termsOfUse: data.termsOfUse,
        supportChannels: data.supportChannels,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return newConfig;
  }

  const [updated] = await db
    .update(installationConfig)
    .set({
      ...data,
      version: existing.version + 1,
      updatedAt: new Date(),
    })
    .where(eq(installationConfig.id, existing.id))
    .returning();

  return updated;
}
