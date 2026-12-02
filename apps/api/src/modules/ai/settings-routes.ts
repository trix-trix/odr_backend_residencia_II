import { AdminAiSettingsResponse, UpdateAiSettingsRequest } from '@residencia/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { withCompany } from '../../db';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import { aiSettingsResponse, deleteAiSettings, readAiSettings, saveAiSettings } from './settings';

const adminAccess = { permission: 'INSTALLATION_CONFIGURE' } as const;

/** A company's own AI provider, model, endpoint and key. The key is write-only. */
export const aiSettingsRoutes: FastifyPluginAsyncZod = async (app) => {
  const keyStorageAvailable = app.config.ai.secretsKey !== undefined;

  app.get(
    '/api/admin/ai-settings',
    {
      config: { access: adminAccess },
      schema: { response: { 200: AdminAiSettingsResponse } },
    },
    async (request) => {
      const row = await withCompany(app.db, companyOf(request).id, readAiSettings);
      return aiSettingsResponse(row, keyStorageAvailable);
    },
  );

  app.put(
    '/api/admin/ai-settings',
    {
      config: { access: adminAccess },
      schema: { body: UpdateAiSettingsRequest, response: { 200: AdminAiSettingsResponse } },
    },
    async (request) => {
      const companyId = companyOf(request).id;
      const row = await withCompany(app.db, companyId, (tx) =>
        saveAiSettings(
          tx,
          companyId,
          accountOf(request),
          request.body,
          app.config.ai.secretsKey,
          new Date(),
        ),
      );
      return aiSettingsResponse(row, keyStorageAvailable);
    },
  );

  app.delete(
    '/api/admin/ai-settings',
    { config: { access: adminAccess } },
    async (request, reply) => {
      const companyId = companyOf(request).id;
      await withCompany(app.db, companyId, (tx) =>
        deleteAiSettings(tx, companyId, accountOf(request)),
      );
      return reply.code(204).send();
    },
  );
};
