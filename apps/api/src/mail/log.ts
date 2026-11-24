import type { FastifyBaseLogger } from 'fastify';

import type { Config } from '../config';
import type { Mailer, MailMessage } from './types';

/**
 * A development mailer that only logs that an e-mail would have been sent. The body is never logged
 * (it may carry personal data); only the recipient and subject are. Replace with a real transport
 * (SMTP, SES) before relying on delivery; see TODO.md.
 */
export function createLogMailer(log: FastifyBaseLogger, from: string): Mailer {
  return {
    async send(message: MailMessage) {
      log.info({ from, to: message.to, subject: message.subject }, 'Mail (log transport)');
    },
  };
}

export function createMailer(config: Config, log: FastifyBaseLogger): Mailer {
  // Only the log transport exists today; config restricts MAIL_TRANSPORT to it.
  return createLogMailer(log, config.mail.from);
}
