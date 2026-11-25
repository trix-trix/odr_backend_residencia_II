import nodemailer from 'nodemailer';
import type { FastifyBaseLogger } from 'fastify';

import type { MailConfig } from '../config';
import type { Mailer, MailMessage } from './types';

export type SmtpMailConfig = Extract<MailConfig, { transport: 'smtp' }>;

/** SMTP errors contain addresses, relay replies, and sometimes credentials. Keep only safe metadata. */
export class MailFailure extends Error {
  constructor(summary: string) {
    super(summary);
    this.name = 'MailFailure';
  }
}

function mailFailure(error: unknown): MailFailure {
  if (error instanceof MailFailure) return error;
  const fields = error instanceof Error ? (error as Error & Record<string, unknown>) : undefined;
  const className = error instanceof Error ? error.constructor.name : typeof error;
  const safeClassName = /^[A-Za-z_$][\w$]*$/.test(className) ? className : 'Error';
  const code =
    typeof fields?.code === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(fields.code)
      ? `, code ${fields.code}`
      : '';
  const responseCode =
    typeof fields?.responseCode === 'number' && Number.isInteger(fields.responseCode)
      ? `, response ${fields.responseCode}`
      : '';
  return new MailFailure(`Mail delivery failed (${safeClassName}${code}${responseCode})`);
}

export function createSmtpMailer(config: SmtpMailConfig, log: FastifyBaseLogger): Mailer {
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: config.requireTls,
    auth: config.auth,
    connectionTimeout: config.timeoutMs,
    greetingTimeout: config.timeoutMs,
    socketTimeout: config.timeoutMs,
  });

  return {
    async send(message: MailMessage) {
      if (/[\r\n]/.test(message.to)) {
        throw new MailFailure('Mail delivery failed (InvalidRecipientHeader)');
      }
      const subject = message.subject.replace(/[\r\n]+/g, ' ');
      try {
        const info = await transporter.sendMail({
          from: config.from,
          to: message.to,
          subject,
          text: message.text,
        });
        log.info({ transport: 'smtp', messageId: info.messageId }, 'Mail sent');
      } catch (error) {
        throw mailFailure(error);
      }
    },
    close() {
      transporter.close();
    },
  };
}
