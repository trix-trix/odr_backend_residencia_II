import { buffer } from 'node:stream/consumers';

import { expect, it } from 'vitest';

import type { Storage } from '../../src/storage/types';

export interface Sent {
  status: number;
  headers: Record<string, string | undefined>;
  body: Buffer;
}

/** Performs an HTTP request against a URL the store issued. */
export type Send = (
  url: string,
  init: { method: string; headers?: Record<string, string>; body?: Buffer },
) => Promise<Sent>;

/**
 * What every store must do with its signed URLs, so no store passes by being
 * lenient where another is strict. `key` must give keys unique to the run.
 */
export function storageContract(
  storage: () => Storage,
  key: (suffix: string) => string,
  send: () => Send,
) {
  const put = async (
    target: string,
    content: Buffer,
    declared = content.length,
    type = 'image/png',
  ) => {
    const upload = await storage().uploadUrl(target, { contentType: type, size: declared }, 60);
    return send()(upload.url, { method: upload.method, headers: upload.headers, body: content });
  };

  it('accepts an upload through its signed URL and serves it back as a download', async () => {
    const content = Buffer.from('conteúdo da foto');
    const stored = key('stored');

    const uploaded = await put(stored, content);
    expect(uploaded.status).toBe(200);
    expect(await storage().stat(stored)).toStrictEqual({ size: content.length });
    expect(await storage().readStart(stored, 4)).toStrictEqual(content.subarray(0, 4));
    expect(await buffer(await storage().read(stored))).toStrictEqual(content);

    const url = await storage().downloadUrl(
      stored,
      { filename: 'foto ç.png', contentType: 'image/png' },
      60,
    );
    const downloaded = await send()(url, { method: 'GET' });
    expect(downloaded.status).toBe(200);
    expect(downloaded.body).toStrictEqual(content);
    expect(downloaded.headers['content-type']).toBe('image/png');
    expect(downloaded.headers['content-disposition']).toMatch(/^attachment;/);
  });

  it('refuses a content type other than the one signed', async () => {
    const upload = await storage().uploadUrl(
      key('typed'),
      { contentType: 'image/png', size: 3 },
      60,
    );
    const sent = await send()(upload.url, {
      method: 'PUT',
      headers: { ...upload.headers, 'Content-Type': 'text/html' },
      body: Buffer.from('abc'),
    });
    expect(sent.status).toBe(403);
    expect(await storage().stat(key('typed'))).toBeNull();
  });

  it('refuses a body of another length than the one signed', async () => {
    expect((await put(key('short'), Buffer.alloc(10), 11)).status).toBe(403);
    expect((await put(key('long'), Buffer.alloc(12), 11)).status).toBe(403);
    expect(await storage().stat(key('short'))).toBeNull();
    expect(await storage().stat(key('long'))).toBeNull();
  });

  it('never replaces an existing object', async () => {
    const once = key('once');
    expect((await put(once, Buffer.from('abc'))).status).toBe(200);
    expect((await put(once, Buffer.from('xyz'))).status).toBe(412);
    expect((await buffer(await storage().read(once))).toString()).toBe('abc');
  });

  it('reports a missing object as absent, and removes idempotently', async () => {
    expect(await storage().stat(key('missing'))).toBeNull();
    await storage().remove(key('missing'));
    await put(key('removed'), Buffer.from('abc'));
    await storage().remove(key('removed'));
    expect(await storage().stat(key('removed'))).toBeNull();
  });

  it('refuses keys of any other shape', async () => {
    for (const malformed of [
      '../outside',
      'tickets/../x',
      '/etc/passwd',
      'tickets//x',
      'Tickets/X',
      'tickets/.part',
      '',
    ]) {
      await expect(
        storage().uploadUrl(malformed, { contentType: 'image/png', size: 1 }, 60),
        malformed,
      ).rejects.toThrow();
      await expect(storage().stat(malformed), malformed).rejects.toThrow();
      await expect(storage().remove(malformed), malformed).rejects.toThrow();
    }
  });
}
