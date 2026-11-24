import fp from 'fastify-plugin';

import type { Config } from '../config';
import { createMailer } from '../mail/log';
import type { Mailer } from '../mail/types';

declare module 'fastify' {
  interface FastifyInstance {
    mailer: Mailer;
  }
}

/** Decorates `app.mailer`. Tests pass their own `mailer`; otherwise it is built from config. */
export default fp<{ config: Config; mailer?: Mailer }>(
  async (app, { config, mailer }) => {
    app.decorate('mailer', mailer ?? createMailer(config, app.log));
  },
  { name: 'mail' },
);
