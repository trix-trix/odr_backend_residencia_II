import { describe, expect, it } from 'vitest';

import {
  buildComposeEnv,
  isLocalSmtpHost,
  parseEnvEntries,
} from '../../../../scripts/compose-env.mjs';

describe('compose-env helpers', () => {
  it('parses KEY=VALUE entries while ignoring comments and blank lines', () => {
    const entries = parseEnvEntries(
      [
        '# comment',
        '',
        'STAFF_LOGIN_SIMULATION=true',
        'AI_API_KEY=sk-test=123',
        'GOVBR_CLIENT_ID=client-1',
      ].join('\n'),
    );

    expect(Object.fromEntries(entries)).toStrictEqual({
      STAFF_LOGIN_SIMULATION: 'true',
      AI_API_KEY: 'sk-test=123',
      GOVBR_CLIENT_ID: 'client-1',
    });
  });

  it('recognizes loopback and blank hosts as local SMTP hosts, including quoted values', () => {
    expect(isLocalSmtpHost(undefined)).toBe(true);
    expect(isLocalSmtpHost('')).toBe(true);
    expect(isLocalSmtpHost('""')).toBe(true);
    expect(isLocalSmtpHost('localhost')).toBe(true);
    expect(isLocalSmtpHost('"localhost"')).toBe(true);
    expect(isLocalSmtpHost("'127.0.0.1'")).toBe(true);
    expect(isLocalSmtpHost('127.0.0.1')).toBe(true);
    expect(isLocalSmtpHost('::1')).toBe(true);
    expect(isLocalSmtpHost('email-smtp.us-east-1.amazonaws.com')).toBe(false);
    expect(isLocalSmtpHost('"email-smtp.us-east-1.amazonaws.com"')).toBe(false);
  });

  it('preserves user-configured optional env vars when regenerating apps/api/.env', () => {
    const previous = [
      'DATABASE_URL=postgresql://myuser:secret@localhost:5432/residencia',
      'REDIS_URL=redis://localhost:6379',
      'SESSION_SECRET=kept-session-secret-0123456789abcdef',
      'SESSION_COOKIE_SECURE=false',
      'STAFF_LOGIN_SIMULATION=true',
      'AI_PROVIDER=openai',
      'AI_MODEL=gpt-5-mini',
      'GOVBR_CLIENT_ID=gov-client',
      'MAIL_FROM=ouvidoria@demo.residencia.test',
    ].join('\n');

    const result = buildComposeEnv({
      previous,
      postgresPort: '55432',
      redisPort: '56379',
      minioPort: '59000',
      generateSecret: () => 'unused-secret',
    });

    expect(result.mailpitConfigured).toBe(false);
    expect(result.skippedMailpitForCustomSmtp).toBe(false);
    const parsed = parseEnvEntries(result.content);
    expect(parsed.get('DATABASE_URL')).toBe(
      'postgresql://myuser:secret@localhost:55432/residencia',
    );
    expect(parsed.get('REDIS_URL')).toBe('redis://localhost:56379');
    expect(parsed.get('SESSION_SECRET')).toBe('kept-session-secret-0123456789abcdef');
    expect(parsed.get('TEST_S3_ENDPOINT')).toBe('http://localhost:59000');
    expect(parsed.get('STAFF_LOGIN_SIMULATION')).toBe('true');
    expect(parsed.get('AI_PROVIDER')).toBe('openai');
    expect(parsed.get('AI_MODEL')).toBe('gpt-5-mini');
    expect(parsed.get('GOVBR_CLIENT_ID')).toBe('gov-client');
    expect(parsed.get('MAIL_FROM')).toBe('ouvidoria@demo.residencia.test');
  });

  it('configures Mailpit SMTP when running and no custom remote SMTP host is set', () => {
    const previous = [
      'SESSION_SECRET=kept-session-secret-0123456789abcdef',
      'STAFF_LOGIN_SIMULATION=true',
      'MAIL_FROM=ouvidoria@demo.residencia.test',
      'MAIL_SMTP_HOST=localhost',
      'MAIL_SMTP_PORT=1025',
    ].join('\n');

    const result = buildComposeEnv({
      previous,
      postgresPort: '55432',
      redisPort: '56379',
      mailpitSmtpPort: '41025',
    });

    expect(result.mailpitConfigured).toBe(true);
    expect(result.skippedMailpitForCustomSmtp).toBe(false);
    const parsed = parseEnvEntries(result.content);
    expect(parsed.get('MAIL_TRANSPORT')).toBe('smtp');
    expect(parsed.get('MAIL_SMTP_HOST')).toBe('localhost');
    expect(parsed.get('MAIL_SMTP_PORT')).toBe('41025');
    expect(parsed.get('MAIL_SMTP_SECURE')).toBe('false');
    expect(parsed.get('MAIL_FROM')).toBe('ouvidoria@demo.residencia.test');
    expect(parsed.get('STAFF_LOGIN_SIMULATION')).toBe('true');
  });

  it('does not overwrite a non-local custom SMTP host even when Mailpit is running', () => {
    const previous = [
      'SESSION_SECRET=kept-session-secret-0123456789abcdef',
      'MAIL_TRANSPORT=smtp',
      'MAIL_SMTP_HOST=email-smtp.us-east-1.amazonaws.com',
      'MAIL_SMTP_PORT=587',
      'MAIL_SMTP_SECURE=false',
      'MAIL_SMTP_REQUIRE_TLS=true',
      'MAIL_SMTP_USER=ses-user',
      'MAIL_SMTP_PASS=ses-pass',
    ].join('\n');

    const result = buildComposeEnv({
      previous,
      postgresPort: '55432',
      redisPort: '56379',
      mailpitSmtpPort: '41025',
    });

    expect(result.mailpitConfigured).toBe(false);
    expect(result.skippedMailpitForCustomSmtp).toBe(true);
    const parsed = parseEnvEntries(result.content);
    expect(parsed.get('MAIL_TRANSPORT')).toBe('smtp');
    expect(parsed.get('MAIL_SMTP_HOST')).toBe('email-smtp.us-east-1.amazonaws.com');
    expect(parsed.get('MAIL_SMTP_PORT')).toBe('587');
    expect(parsed.get('MAIL_SMTP_SECURE')).toBe('false');
    expect(parsed.get('MAIL_SMTP_REQUIRE_TLS')).toBe('true');
    expect(parsed.get('MAIL_SMTP_USER')).toBe('ses-user');
    expect(parsed.get('MAIL_SMTP_PASS')).toBe('ses-pass');
  });

  it('replaces quoted loopback SMTP hosts with the mapped Mailpit port when running', () => {
    const previous = [
      'SESSION_SECRET=kept-session-secret-0123456789abcdef',
      'MAIL_TRANSPORT=smtp',
      'MAIL_SMTP_HOST="localhost"',
      'MAIL_SMTP_PORT=1025',
    ].join('\n');

    const result = buildComposeEnv({
      previous,
      postgresPort: '55432',
      redisPort: '56379',
      mailpitSmtpPort: '42025',
    });

    expect(result.mailpitConfigured).toBe(true);
    expect(result.skippedMailpitForCustomSmtp).toBe(false);
    const parsed = parseEnvEntries(result.content);
    expect(parsed.get('MAIL_SMTP_HOST')).toBe('localhost');
    expect(parsed.get('MAIL_SMTP_PORT')).toBe('42025');
  });

  it('clears previously Mailpit-managed SMTP settings once Mailpit stops while keeping manual settings', () => {
    const withMailpit = buildComposeEnv({
      previous: [
        'SESSION_SECRET=kept-session-secret-0123456789abcdef',
        'STAFF_LOGIN_SIMULATION=true',
        'MAIL_FROM=ouvidoria@demo.residencia.test',
      ].join('\n'),
      postgresPort: '55432',
      redisPort: '56379',
      mailpitSmtpPort: '41025',
    });
    expect(withMailpit.mailpitConfigured).toBe(true);

    const afterStop = buildComposeEnv({
      previous: withMailpit.content,
      postgresPort: '55432',
      redisPort: '56379',
      mailpitSmtpPort: null,
    });
    const parsed = parseEnvEntries(afterStop.content);
    expect(parsed.get('MAIL_TRANSPORT')).toBeUndefined();
    expect(parsed.get('MAIL_SMTP_HOST')).toBeUndefined();
    expect(parsed.get('MAIL_SMTP_PORT')).toBeUndefined();
    expect(parsed.get('MAIL_SMTP_SECURE')).toBeUndefined();
    expect(parsed.get('MAIL_FROM')).toBe('ouvidoria@demo.residencia.test');
    expect(parsed.get('STAFF_LOGIN_SIMULATION')).toBe('true');

    // Manual local SMTP without the Mailpit marker stays untouched when Mailpit is stopped.
    const manualLocal = buildComposeEnv({
      previous: [
        'SESSION_SECRET=kept-session-secret-0123456789abcdef',
        'MAIL_TRANSPORT=smtp',
        'MAIL_SMTP_HOST=127.0.0.1',
        'MAIL_SMTP_PORT=2525',
      ].join('\n'),
      postgresPort: '55432',
      redisPort: '56379',
      mailpitSmtpPort: null,
    });
    const manualParsed = parseEnvEntries(manualLocal.content);
    expect(manualParsed.get('MAIL_TRANSPORT')).toBe('smtp');
    expect(manualParsed.get('MAIL_SMTP_HOST')).toBe('127.0.0.1');
    expect(manualParsed.get('MAIL_SMTP_PORT')).toBe('2525');
  });
});
