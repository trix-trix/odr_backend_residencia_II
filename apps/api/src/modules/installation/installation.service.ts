import { eq } from 'drizzle-orm';
import type { Database } from '../../db';
import { installationConfig, type InstallationConfig } from '../../db/schema';

export class InstallationService {
  /**
   * Consulta pública da Identidade Visual e Termos de Uso (pré-login)
   */
  static async getPublicConfig(db: Database) {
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

    return config || null;
  }

  /**
   * Consulta administrativa completa dos dados da instalação
   */
  static async getFullConfig(db: Database) {
    const [config] = await db.select().from(installationConfig).limit(1);
    return config || null;
  }

  /**
   * Atualização/Parametrização dos dados da instalação (Linha Única)
   */
  static async updateConfig(
    db: Database,
    data: Partial<Omit<InstallationConfig, 'id' | 'createdAt' | 'updatedAt'>>,
  ) {
    const existing = await this.getFullConfig(db);

    if (!existing) {
      const [newConfig] = await db
        .insert(installationConfig)
        .values({
          id: crypto.randomUUID(),
          version: 1,
          legalName: data.legalName || 'Empresa Titular',
          tradeName: data.tradeName || 'Nome Fantasia',
          cpfCnpj: data.cpfCnpj || '00000000000000',
          logoUrl: data.logoUrl,
          primaryColor: data.primaryColor || '#000000',
          secondaryColor: data.secondaryColor || '#ffffff',
          backgroundColor: data.backgroundColor || '#f4f4f5',
          termsOfUse: data.termsOfUse,
          supportChannels: data.supportChannels,
          createdAt: new Date(),
          updatedAt: new Date(),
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
}