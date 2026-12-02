import { describe, expect, it } from 'vitest';

import { loadConfig } from '../src/config';
import { MEDIA_TYPES } from '../src/modules/attachments/media-type';

const required = {
  DATABASE_URL: 'postgresql://localhost/residencia',
  REDIS_URL: 'redis://localhost:6379',
  SESSION_SECRET: 'x'.repeat(32),
};

describe('loadConfig', () => {
  it('defaults to the log mail transport', () => {
    expect(loadConfig(required).mail).toStrictEqual({
      transport: 'log',
      from: 'no-reply@localhost',
    });
  });

  it('validates SMTP transport settings and credentials', () => {
    expect(() => loadConfig({ ...required, MAIL_TRANSPORT: 'unknown' })).toThrow('MAIL_TRANSPORT');
    expect(() => loadConfig({ ...required, MAIL_TRANSPORT: 'smtp' })).toThrow(
      'MAIL_SMTP_HOST is required',
    );
    for (const partialAuth of [{ MAIL_SMTP_USER: 'user' }, { MAIL_SMTP_PASS: 'pass' }]) {
      expect(() =>
        loadConfig({
          ...required,
          MAIL_TRANSPORT: 'smtp',
          MAIL_SMTP_HOST: 'localhost',
          ...partialAuth,
        }),
      ).toThrow('Set both MAIL_SMTP_USER and MAIL_SMTP_PASS');
    }

    expect(
      loadConfig({
        ...required,
        MAIL_TRANSPORT: 'smtp',
        MAIL_SMTP_HOST: 'relay.example',
        MAIL_SMTP_PORT: '2525',
        MAIL_SMTP_SECURE: 'true',
        MAIL_SMTP_REQUIRE_TLS: 'true',
        MAIL_SMTP_TIMEOUT_SECONDS: '21',
      }).mail,
    ).toStrictEqual({
      transport: 'smtp',
      from: 'no-reply@localhost',
      host: 'relay.example',
      port: 2525,
      secure: true,
      requireTls: true,
      auth: undefined,
      timeoutMs: 21_000,
    });

    expect(
      loadConfig({
        ...required,
        MAIL_TRANSPORT: 'smtp',
        MAIL_SMTP_HOST: 'relay.example',
        MAIL_SMTP_USER: 'user',
        MAIL_SMTP_PASS: 'secret',
      }).mail,
    ).toMatchObject({
      transport: 'smtp',
      host: 'relay.example',
      port: 587,
      secure: false,
      requireTls: false,
      auth: { user: 'user', pass: 'secret' },
      timeoutMs: 15_000,
    });
  });

  it('defaults to local storage, every recognised type and secure cookies', () => {
    const config = loadConfig(required);

    expect(config.storage).toStrictEqual({ type: 'local', root: 'data/attachments' });
    expect([...config.attachments.allowedTypes]).toStrictEqual([...MEDIA_TYPES]);
    expect(config.attachments.maxFileBytes).toBe(10 * 1024 * 1024);
    expect(config.attachments.uploadUrlTtlSeconds).toBe(300);
    expect(config.session.cookieSecure).toBe(true);
    expect(config.govBr).toBeUndefined();
    expect(config.companySignupRateLimit).toBe(3);
    // Signup replaced the bootstrap administrator, so the setting is gone.
    expect(config).not.toHaveProperty('bootstrapAdmin');
  });

  it('derives the redis queue, topic and cache settings from one namespace', () => {
    expect(loadConfig(required).redis).toStrictEqual({
      cache: {
        prefix: 'residencia:cache:',
        defaultTtlSeconds: 1800,
        ttlSeconds: { roles: 7200, sectors: 3600, categories: 3600, 'installation-config': 3600 },
      },
      queue: {
        prefix: 'residencia:queue:',
        dlqSuffix: ':dlq',
        maxAttempts: 3,
        workerIntervalSeconds: 5,
      },
      topic: { prefix: 'residencia:topic:' },
    });

    const custom = loadConfig({
      ...required,
      REDIS_NAMESPACE: 'x:y',
      REDIS_QUEUE_MAX_ATTEMPTS: '5',
      REDIS_CACHE_DEFAULT_TTL_SECONDS: '60',
    }).redis;
    expect(custom.queue).toMatchObject({ prefix: 'x:y:queue:', maxAttempts: 5 });
    expect(custom.cache).toMatchObject({ prefix: 'x:y:cache:', defaultTtlSeconds: 60 });
    expect(custom.topic.prefix).toBe('x:y:topic:');
  });

  it('refuses an unknown store, an S3 store without a bucket, and half a key pair', () => {
    expect(() => loadConfig({ ...required, STORAGE_TYPE: 'ftp' })).toThrow('STORAGE_TYPE');
    expect(() => loadConfig({ ...required, STORAGE_TYPE: 's3' })).toThrow('STORAGE_S3_BUCKET');
    expect(() =>
      loadConfig({
        ...required,
        STORAGE_TYPE: 's3',
        STORAGE_S3_BUCKET: 'b',
        STORAGE_S3_ACCESS_KEY: 'half',
      }),
    ).toThrow('or neither');
  });

  it('refuses attachment settings it cannot honour', () => {
    expect(() =>
      loadConfig({ ...required, ATTACHMENT_ALLOWED_TYPES: 'image/png,image/svg+xml' }),
    ).toThrow('image/svg+xml');
    expect(() =>
      loadConfig({
        ...required,
        ATTACHMENT_MAX_FILE_SIZE: '2MB',
        ATTACHMENT_MAX_TOTAL_SIZE_PER_TICKET: '1MB',
      }),
    ).toThrow('per-chamado total');
    expect(() => loadConfig({ ...required, ATTACHMENT_UPLOAD_URL_TTL_SECONDS: '0' })).toThrow(
      'lifetimes',
    );
  });

  it('reads sizes in binary units', () => {
    const config = loadConfig({ ...required, ATTACHMENT_MAX_FILE_SIZE: '64KB' });
    expect(config.attachments.maxFileBytes).toBe(65_536);
  });

  it('requires a long session secret, and a redirect URI with Gov.br', () => {
    expect(() => loadConfig({ ...required, SESSION_SECRET: 'short' })).toThrow('SESSION_SECRET');
    expect(() => loadConfig({ ...required, GOVBR_CLIENT_ID: 'client' })).toThrow(
      'GOVBR_REDIRECT_URI',
    );
  });
});

describe('staff login simulation', () => {
  it('is off by default and on when asked outside production', () => {
    expect(loadConfig(required).staffLoginSimulation).toBe(false);
    expect(loadConfig({ ...required, STAFF_LOGIN_SIMULATION: 'true' }).staffLoginSimulation).toBe(
      true,
    );
    expect(
      loadConfig({ ...required, STAFF_LOGIN_SIMULATION: 'true', NODE_ENV: 'development' })
        .staffLoginSimulation,
    ).toBe(true);
  });

  it('refuses to start with the simulation on in production', () => {
    expect(() =>
      loadConfig({ ...required, STAFF_LOGIN_SIMULATION: 'true', NODE_ENV: 'production' }),
    ).toThrow('STAFF_LOGIN_SIMULATION must not be enabled when NODE_ENV is production');
    expect(loadConfig({ ...required, NODE_ENV: 'production' })).toMatchObject({
      production: true,
      staffLoginSimulation: false,
    });
  });

  it('leaves AI assistance off by default', () => {
    expect(loadConfig(required).ai).toStrictEqual({
      fallback: 'disabled',
      secretsKey: undefined,
      timeoutMs: 15_000,
      rateLimit: 15,
    });
  });

  it('offers only the mock as a platform-wide AI, since companies bring their own provider', () => {
    expect(loadConfig({ ...required, AI_PROVIDER: 'mock' }).ai.fallback).toBe('mock');
    for (const provider of ['gemini', 'openai', 'anthropic']) {
      expect(() => loadConfig({ ...required, AI_PROVIDER: provider })).toThrow(
        'Remote providers are set per company',
      );
    }
    expect(() => loadConfig({ ...required, AI_PROVIDER: 'claude' })).toThrow('AI_PROVIDER');
  });

  it('reads the key that seals company AI keys, and refuses one of the wrong size', () => {
    const key = Buffer.alloc(32, 7);
    expect(
      loadConfig({ ...required, AI_SECRETS_KEY: key.toString('base64') }).ai.secretsKey,
    ).toStrictEqual(key);
    expect(() =>
      loadConfig({ ...required, AI_SECRETS_KEY: Buffer.alloc(16).toString('base64') }),
    ).toThrow('AI_SECRETS_KEY');
    expect(() => loadConfig({ ...required, AI_SECRETS_KEY: 'not base64!' })).toThrow(
      'AI_SECRETS_KEY',
    );
  });

  it('takes AI limits and refuses bad ones', () => {
    expect(loadConfig({ ...required, AI_TIMEOUT_MS: '2500', AI_RATE_LIMIT: '3' }).ai).toMatchObject(
      { timeoutMs: 2500, rateLimit: 3 },
    );
    expect(() => loadConfig({ ...required, AI_TIMEOUT_MS: '0' })).toThrow('AI_TIMEOUT_MS');
    expect(() => loadConfig({ ...required, AI_RATE_LIMIT: '-1' })).toThrow('AI_RATE_LIMIT');
  });
});
