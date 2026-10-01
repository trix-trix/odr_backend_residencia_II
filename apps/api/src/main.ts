import { createClient } from 'redis';

import { GovBrClient } from './adapters/security/govbr';
import { createStorage } from './adapters/storage';
import { buildApp } from './app';
import { loadConfig } from './config';
import { provisionBootstrapAdmin } from './core/services/bootstrap-admin';
import { connectDatabase } from './db/client';
import { runMigrations } from './db/migrator';

const config = loadConfig();

const database = connectDatabase(config.databaseUrl);
if (config.migrateOnStart) {
  await runMigrations(database.db);
}
const redis = createClient({ url: config.redisUrl });
await redis.connect();

const app = await buildApp({
  config,
  db: database.db,
  redis,
  storage: await createStorage(config.storage),
  govBr: config.govBr ? await GovBrClient.discover(config.govBr) : null,
  logger:
    process.stdout.isTTY && process.env['NODE_ENV'] !== 'production'
      ? { level: config.logLevel, transport: { target: 'pino-pretty' } }
      : { level: config.logLevel },
});

if (!config.govBr) {
  app.log.warn('No Gov.br client is configured, so staff cannot sign in');
}
// Staff rows must exist before a Gov.br login can match one, so without this
// nothing could create the first administrator.
if (config.bootstrapAdmin) {
  const created = await provisionBootstrapAdmin(
    database.db,
    config.bootstrapAdmin.cpf,
    config.bootstrapAdmin.name,
  );
  if (created) {
    app.log.info(
      { employeeId: created.id },
      'Provisioned the bootstrap administrator; sign in through Gov.br with that CPF',
    );
  }
}

let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) {
    return;
  }
  closing = true;
  app.log.info({ signal }, 'Shutting down');
  await app.close();
  await Promise.allSettled([redis.quit(), database.close()]);
}
process.once('SIGINT', (signal) => void shutdown(signal));
process.once('SIGTERM', (signal) => void shutdown(signal));

await app.listen({ host: config.host, port: config.port });
