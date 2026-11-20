import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { getFullConfig, getPublicConfig, updateConfig } from './installation.service';

const updateInstallationBodySchema = z.object({
  legalName: z.string().max(200).optional(),
  tradeName: z.string().max(200).optional(),
  cpfCnpj: z.string().max(18).optional(),
  logoUrl: z.string().max(500).nullable().optional(),
  primaryColor: z.string().max(7).nullable().optional(),
  secondaryColor: z.string().max(7).nullable().optional(),
  backgroundColor: z.string().max(7).nullable().optional(),
  termsOfUse: z.string().nullable().optional(),
  supportChannels: z.string().nullable().optional(),
});

export const installationRoutes: FastifyPluginAsyncZod = async (app) => {
  // Rotas Publicas (Disponiveis antes do login)
  app.get(
    '/public/installation-config',
    { config: { access: 'public', company: 'none' } },
    async (_request, reply) => {
      const config = await getPublicConfig(app.db);
      return reply.status(200).send({ data: config });
    },
  );

  // Rotas Administrativas (Protegidas)
  app.get(
    '/admin/installation-config',
    { config: { access: 'authenticated', company: 'none' } },
    async (_request, reply) => {
      const config = await getFullConfig(app.db);
      return reply.status(200).send({ data: config });
    },
  );

  app.put(
    '/admin/installation-config',
    {
      config: { access: 'authenticated', company: 'none' },
      schema: { body: updateInstallationBodySchema },
    },
    async (request, reply) => {
      const updated = await updateConfig(app.db, request.body);
      return reply.status(200).send({ data: updated });
    },
  );
};
