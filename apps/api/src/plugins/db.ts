import fp from 'fastify-plugin';

import type { Config } from '../config';
import type { Database } from '../db';

/** The Redis commands the app uses, so any client with them will do. */
export interface Redis {
  get(key: string): Promise<string | null>;
  set(
    key: string,
    value: string,
    options: { expiration: { type: 'EX'; value: number }; condition?: 'NX' },
  ): Promise<unknown>;
  del(keys: string | string[]): Promise<number>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  ping(): Promise<string>;
}

declare module 'fastify' {
  interface FastifyInstance {
    config: Config;
    db: Database;
    redis: Redis;
  }
}

export default fp<{ config: Config; db: Database; redis: Redis }>(
  async (app, { config, db, redis }) => {
    app.decorate('config', config);
    app.decorate('db', db);
    app.decorate('redis', redis);
  },
  { name: 'db' },
);
