import type { FastifyBaseLogger } from 'fastify';

import type { Config } from '../config';
import { createLogMailer } from './log';
import { createSmtpMailer } from './smtp';
import type { Mailer } from './types';

export function createMailer(config: Config, log: FastifyBaseLogger): Mailer {
  switch (config.mail.transport) {
    case 'log':
      return createLogMailer(log, config.mail.from);
    case 'smtp':
      return createSmtpMailer(config.mail, log);
  }
}

export { createLogMailer } from './log';
export { createSmtpMailer, MailFailure } from './smtp';
export type { SmtpMailConfig } from './smtp';
export type { Mailer, MailMessage } from './types';
