import type { FastifyInstance } from 'fastify';
import type { Database } from '../../db';
import { InstallationService } from './installation.service';

export async function installationRoutes(app: FastifyInstance & { db?: Database }) {
  // Rotas Públicas (Disponíveis antes do login)
  app.get('/public/installation-config', async (request, reply) => {
    const db = (request.server as any).db || (app as any).db;
    const config = await InstallationService.getPublicConfig(db);
    return reply.status(200).send({ data: config });
  });

  // Rotas Administrativas (Protegidas)
  app.get('/admin/installation-config', async (request, reply) => {
    const db = (request.server as any).db || (app as any).db;
    const config = await InstallationService.getFullConfig(db);
    return reply.status(200).send({ data: config });
  });

  app.put('/admin/installation-config', async (request, reply) => {
    const db = (request.server as any).db || (app as any).db;
    const body = request.body as any;
    const updated = await InstallationService.updateConfig(db, body);
    return reply.status(200).send({ data: updated });
  });
}