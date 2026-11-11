import { createClient } from 'redis';

import { buildApp } from './app';
import { loadConfig } from './config';
import { connectDatabase, runMigrations } from './db';
import { createGovBrClient } from './modules/auth/govbr';
import { createStorage } from './plugins/storage';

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
  storage: await createStorage(config),
  govBr: config.govBr ? await createGovBrClient(config.govBr) : null,
  logger:
    process.stdout.isTTY && process.env['NODE_ENV'] !== 'production'
      ? { level: config.logLevel, transport: { target: 'pino-pretty' } }
      : { level: config.logLevel },
});

if (!config.govBr) {
  app.log.warn('No Gov.br client is configured, so staff cannot sign in');
}

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'Shutting down');
  await app.close();
  await Promise.allSettled([redis.quit(), database.close()]);
};
process.once('SIGINT', (signal) => void shutdown(signal));
process.once('SIGTERM', (signal) => void shutdown(signal));

await app.listen({ host: config.host, port: config.port });
