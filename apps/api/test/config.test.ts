import { describe, expect, it } from 'vitest';

import { loadConfig } from '../src/config';
import { ATTACHMENT_MEDIA_TYPES } from '../src/core/domain/attachment-media-type';

const required = {
  DATABASE_URL: 'postgresql://localhost/residencia',
  REDIS_URL: 'redis://localhost:6379',
  SESSION_SECRET: 'x'.repeat(32),
};

/** The storage choice, the limits and the session secret fail at startup rather than on use. */
describe('loadConfig', () => {
  it('stores on local disk by default, accepting every recognised type', () => {
    const config = loadConfig(required);

    expect(config.storage).toStrictEqual({ type: 'local', root: 'data/attachments' });
    expect([...config.attachments.allowedTypes]).toStrictEqual([...ATTACHMENT_MEDIA_TYPES]);
    expect(config.attachments.maxFileBytes).toBe(10 * 1024 * 1024);
    expect(config.attachments.maxBytesPerTicket).toBe(50 * 1024 * 1024);
    expect(config.session.cookieSecure).toBe(true);
    expect(config.session.timeoutSeconds).toBe(1800);
    expect(config.govBr).toBeUndefined();
  });

  it('refuses an unknown store rather than accepting uploads with nowhere to go', () => {
    expect(() => loadConfig({ ...required, STORAGE_TYPE: 'ftp' })).toThrow('STORAGE_TYPE');
  });

  it('requires a bucket for S3, and both keys or neither', () => {
    expect(() => loadConfig({ ...required, STORAGE_TYPE: 's3' })).toThrow(
      'STORAGE_S3_BUCKET is required',
    );
    expect(() =>
      loadConfig({
        ...required,
        STORAGE_TYPE: 's3',
        STORAGE_S3_BUCKET: 'b',
        STORAGE_S3_ACCESS_KEY: 'only-half',
      }),
    ).toThrow('or neither');
  });

  it('stops on an attachment type the application cannot recognise', () => {
    expect(() =>
      loadConfig({ ...required, STORAGE_ALLOWED_TYPES: 'image/png,image/svg+xml' }),
    ).toThrow('image/svg+xml');
  });

  it('reads sizes with binary units', () => {
    const config = loadConfig({
      ...required,
      STORAGE_MAX_FILE_SIZE: '64KB',
      STORAGE_MAX_TOTAL_SIZE_PER_TICKET: '100KB',
    });
    expect(config.attachments.maxFileBytes).toBe(65_536);
    expect(config.attachments.maxBytesPerTicket).toBe(102_400);
  });

  it('refuses a single file larger than a whole chamado may hold', () => {
    expect(() =>
      loadConfig({
        ...required,
        STORAGE_MAX_FILE_SIZE: '2MB',
        STORAGE_MAX_TOTAL_SIZE_PER_TICKET: '1MB',
      }),
    ).toThrow('per-chamado total');
  });

  it('requires a session secret long enough to sign cookies', () => {
    expect(() => loadConfig({ ...required, SESSION_SECRET: 'short' })).toThrow('SESSION_SECRET');
  });

  it('enables Gov.br only with a client, and then needs a redirect URI', () => {
    expect(() => loadConfig({ ...required, GOVBR_CLIENT_ID: 'client' })).toThrow(
      'GOVBR_REDIRECT_URI',
    );
    const config = loadConfig({
      ...required,
      GOVBR_CLIENT_ID: 'client',
      GOVBR_REDIRECT_URI: 'https://residencia.example/login/oauth2/code/govbr',
    });
    expect(config.govBr?.issuer).toBe('https://sso.acesso.gov.br');
    expect(config.govBr?.cpfClaim).toBe('cpf');
  });
});
