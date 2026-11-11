import { createHmac } from 'node:crypto';

import fp from 'fastify-plugin';

import type { Config } from '../config';
import { createLocalStorage } from '../storage/local';
import { guardStorage } from '../storage/failure';
import { createS3Storage } from '../storage/s3';
import type { Storage } from '../storage/types';

declare module 'fastify' {
  interface FastifyInstance {
    storage: Storage;
  }
}

export async function createStorage(config: Config): Promise<Storage> {
  if (config.storage.type === 's3') {
    return createS3Storage(config.storage);
  }
  // Its own key, derived so a leaked storage URL says nothing about session cookies.
  const secret = createHmac('sha256', config.session.secret).update('local-storage').digest('hex');
  return createLocalStorage({ root: config.storage.root, secret });
}

export default fp<{ storage: Storage }>(
  async (app, { storage }) => {
    app.decorate('storage', guardStorage(storage));
    if (storage.routes) {
      await app.register(storage.routes);
    }
  },
  { name: 'storage', dependencies: ['auth'] },
);
