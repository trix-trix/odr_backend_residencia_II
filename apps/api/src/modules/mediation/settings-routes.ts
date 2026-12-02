import { MediationSettingsResponse, UpdateMediationSettingsRequest } from '@residencia/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { withCompany } from '../../db';
import { companyOf } from '../../plugins/company';
import { readMediationSettings, saveMediationSettings } from './settings';

const adminAccess = { permission: 'INSTALLATION_CONFIGURE' } as const;

/** A company's mediation deadlines, in calendar days. */
export const mediationSettingsRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/api/admin/mediation-settings',
    {
      config: { access: adminAccess },
      schema: { response: { 200: MediationSettingsResponse } },
    },
    async (request) => withCompany(app.db, companyOf(request).id, readMediationSettings),
  );

  app.put(
    '/api/admin/mediation-settings',
    {
      config: { access: adminAccess },
      schema: {
        body: UpdateMediationSettingsRequest,
        response: { 200: MediationSettingsResponse },
      },
    },
    async (request) => {
      const companyId = companyOf(request).id;
      return withCompany(app.db, companyId, (tx) =>
        saveMediationSettings(tx, companyId, request.body, new Date()),
      );
    },
  );
};
