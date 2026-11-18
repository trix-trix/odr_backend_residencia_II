import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import Fastify, { type FastifyInstance } from 'fastify';
import { validatorCompiler } from 'fastify-type-provider-zod';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createLocalStorage } from '../../src/storage/local';
import type { Storage } from '../../src/storage/types';
import { type Send, storageContract } from './storage-contract';

describe('local storage', () => {
  let root: string;
  let storage: Storage;
  let app: FastifyInstance;

  const send: Send = async (url, init) => {
    const response = await app.inject({
      url,
      method: init.method as 'GET' | 'PUT',
      ...(init.headers ? { headers: init.headers } : {}),
      ...(init.body ? { payload: init.body } : {}),
    });
    return {
      status: response.statusCode,
      headers: response.headers as Record<string, string | undefined>,
      body: response.rawPayload,
    };
  };

  beforeAll(async () => {
    root = mkdtempSync(path.join(tmpdir(), 'residencia-storage-'));
    storage = createLocalStorage({ root, secret: 'test signing secret' });
    app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    await app.register(storage.routes!);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  });

  let run = 0;
  storageContract(
    () => storage,
    (suffix) => `tickets/run-${run++}/${suffix}`,
    () => send,
  );

  it('refuses a tampered or expired URL', async () => {
    const upload = await storage.uploadUrl(
      'tickets/abc/tampered',
      { contentType: 'image/png', size: 3 },
      60,
    );
    const tampered = upload.url.replace(/\.([^.])/, (_, first) => `.${first === 'x' ? 'y' : 'x'}`);
    expect(
      (await send(tampered, { method: 'PUT', headers: upload.headers, body: Buffer.from('abc') }))
        .status,
    ).toBe(403);

    const expiring = await storage.uploadUrl(
      'tickets/abc/late',
      { contentType: 'image/png', size: 3 },
      1,
    );
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 5_000);
    try {
      expect(
        (
          await send(expiring.url, {
            method: 'PUT',
            headers: expiring.headers,
            body: Buffer.from('abc'),
          })
        ).status,
      ).toBe(403);
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves no temporary file behind after a refused upload', async () => {
    const upload = await storage.uploadUrl(
      'tickets/abc/partial',
      { contentType: 'image/png', size: 3 },
      60,
    );
    await send(upload.url, {
      method: 'PUT',
      headers: { ...upload.headers, 'content-length': '3' },
      body: Buffer.from('ab'),
    });
    const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter(
      (entry) => entry.isFile() && entry.name.endsWith('.part'),
    );
    expect(files).toStrictEqual([]);
  });
});
