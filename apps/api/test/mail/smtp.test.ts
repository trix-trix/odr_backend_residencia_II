import { createServer, type Server } from 'node:net';
import type { FastifyBaseLogger } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadConfig } from '../../src/config';
import { createMailer, createLogMailer, createSmtpMailer, MailFailure } from '../../src/mail';

type CapturedMail = { from?: string; to?: string; data?: string };

async function smtpServer(options: { auth?: boolean; rejectRecipient?: boolean } = {}) {
  const mails: CapturedMail[] = [];
  let authenticated = false;
  const server: Server = createServer((socket) => {
    let buffer = '';
    let current: CapturedMail = {};
    let dataMode = false;
    let authMode: 'plain' | 'login-user' | 'login-pass' | undefined;
    socket.write('220 localhost ESMTP\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (dataMode) {
          if (line === '.') {
            dataMode = false;
            mails.push(current);
            socket.write('250 2.0.0 queued as test-message\r\n');
          } else {
            current.data = `${current.data ?? ''}${line}\n`;
          }
          continue;
        }
        if (authMode === 'plain') {
          authenticated = true;
          authMode = undefined;
          socket.write('235 2.7.0 authenticated\r\n');
          continue;
        }
        if (authMode === 'login-user') {
          authMode = 'login-pass';
          socket.write('334 UGFzc3dvcmQ6\r\n');
          continue;
        }
        if (authMode === 'login-pass') {
          authenticated = true;
          authMode = undefined;
          socket.write('235 2.7.0 authenticated\r\n');
          continue;
        }
        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO ') || upper.startsWith('HELO ')) {
          socket.write(
            options.auth
              ? '250-localhost\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 1000000\r\n'
              : '250 localhost\r\n',
          );
        } else if (upper.startsWith('AUTH PLAIN')) {
          if (line.split(' ').length > 2) {
            authenticated = true;
            socket.write('235 2.7.0 authenticated\r\n');
          } else {
            authMode = 'plain';
            socket.write('334 \r\n');
          }
        } else if (upper === 'AUTH LOGIN') {
          authMode = 'login-user';
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          current = { from: line.slice(10).trim() };
          socket.write('250 2.1.0 sender ok\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          current.to = line.slice(8).trim();
          socket.write(
            options.rejectRecipient
              ? '550 5.1.1 user@secret.example unknown\r\n'
              : '250 2.1.5 recipient ok\r\n',
          );
        } else if (upper === 'DATA') {
          dataMode = true;
          socket.write('354 end with dot\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 bye\r\n');
          socket.end();
        } else {
          socket.write('250 ok\r\n');
        }
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('SMTP mock did not bind');
  return {
    host: '127.0.0.1',
    port: address.port,
    mails,
    get authenticated() {
      return authenticated;
    },
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}

const config = (host: string, port: number, auth?: { user: string; pass: string }) => ({
  transport: 'smtp' as const,
  from: 'notices@example.test',
  host,
  port,
  secure: false,
  requireTls: false,
  auth,
  timeoutMs: 1500,
});

function testLogger() {
  const entries: Array<{ args: unknown[] }> = [];
  const log = {
    info: (...args: unknown[]) => entries.push({ args }),
  } as unknown as FastifyBaseLogger;
  return { log, entries };
}

afterEach(() => vi.restoreAllMocks());

describe('SMTP mailer', () => {
  it('delivers plain text over TCP and logs no recipient or body', async () => {
    const server = await smtpServer();
    const { log, entries } = testLogger();
    const mailer = createSmtpMailer(config(server.host, server.port), log);
    try {
      await mailer.send({
        to: 'person@example.test',
        subject: 'Case update',
        text: 'Private case details',
      });
      expect(server.mails[0]).toMatchObject({
        from: '<notices@example.test>',
        to: '<person@example.test>',
      });
      expect(server.mails[0]?.data).toContain('Private case details');
      const logged = JSON.stringify(entries);
      expect(logged).toContain('Mail sent');
      expect(logged).not.toContain('person@example.test');
      expect(logged).not.toContain('Private case details');
    } finally {
      await mailer.close?.();
      await server.close();
    }
  });

  it('authenticates when configured', async () => {
    const server = await smtpServer({ auth: true });
    const mailer = createSmtpMailer(
      config(server.host, server.port, { user: 'smtp-user', pass: 'smtp-password' }),
      testLogger().log,
    );
    try {
      await mailer.send({ to: 'person@example.test', subject: 'Hello', text: 'Body' });
      expect(server.authenticated).toBe(true);
    } finally {
      await mailer.close?.();
      await server.close();
    }
  });

  it('replaces relay errors with safe MailFailure metadata', async () => {
    const server = await smtpServer({ rejectRecipient: true });
    const mailer = createSmtpMailer(
      config(server.host, server.port, { user: 'smtp-user', pass: 'smtp-password' }),
      testLogger().log,
    );
    try {
      const failure = await mailer
        .send({ to: 'private@example.test', subject: 'Hello', text: 'Body' })
        .catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(MailFailure);
      const message = (failure as Error).message;
      expect(message).toContain('550');
      expect(message).not.toContain('user@secret.example');
      expect(message).not.toContain('smtp-user');
      expect(message).not.toContain('smtp-password');
      expect(failure).not.toHaveProperty('cause');
    } finally {
      await mailer.close?.();
      await server.close();
    }
  });

  it('wraps connection failures and rejects recipient header injection', async () => {
    const closed = await smtpServer();
    const port = closed.port;
    await closed.close();
    const mailer = createSmtpMailer(config('127.0.0.1', port), testLogger().log);
    await expect(
      mailer.send({ to: 'a@example.test', subject: 's', text: 't' }),
    ).rejects.toBeInstanceOf(MailFailure);
    await expect(
      mailer.send({ to: 'a@example.test\r\nBcc: x@example.test', subject: 's', text: 't' }),
    ).rejects.toBeInstanceOf(MailFailure);
    await mailer.close?.();
  });

  it('selects configured transports and closes SMTP cleanly', async () => {
    const logMailer = createMailer(
      loadConfig({
        DATABASE_URL: 'postgresql://localhost/residencia',
        REDIS_URL: 'redis://localhost:6379',
        SESSION_SECRET: 'x'.repeat(32),
      }),
      testLogger().log,
    );
    expect(logMailer).toBeDefined();
    expect(createLogMailer(testLogger().log, 'from@example.test')).toBeDefined();

    const server = await smtpServer();
    const smtpMailer = createMailer(
      loadConfig({
        DATABASE_URL: 'postgresql://localhost/residencia',
        REDIS_URL: 'redis://localhost:6379',
        SESSION_SECRET: 'x'.repeat(32),
        MAIL_TRANSPORT: 'smtp',
        MAIL_SMTP_HOST: server.host,
        MAIL_SMTP_PORT: String(server.port),
      }),
      testLogger().log,
    );
    try {
      await smtpMailer.send({ to: 'person@example.test', subject: 'Hello', text: 'Body' });
      await smtpMailer.close?.();
    } finally {
      await server.close();
    }
  });
});
