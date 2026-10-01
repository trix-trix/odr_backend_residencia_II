import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';

import { expect, it } from 'vitest';

import { StorageError } from '../../../src/core/errors';
import type { StoragePort } from '../../../src/core/ports/storage';

export function stream(length: number): Readable {
  return Readable.from([Buffer.alloc(length)]);
}

/**
 * What every StoragePort must do, whatever holds the bytes. Each adapter's
 * test runs this, so an adapter cannot pass by being lenient where another is
 * strict. `key` must give keys unique to the test run.
 */
export function storagePortContract(
  storage: () => StoragePort,
  key: (suffix: string) => string,
): void {
  it('stores, reads and deletes an object', async () => {
    const content = Buffer.from('conteúdo', 'utf8');
    const stored = key('stored');

    await storage().put(stored, Readable.from([content]), content.length, 'text/plain');

    expect(await storage().exists(stored)).toBe(true);
    expect(await buffer(await storage().open(stored))).toStrictEqual(content);
    await storage().delete(stored);
    expect(await storage().exists(stored)).toBe(false);
    // Deleting what is not there is not an error.
    await storage().delete(stored);
  });

  it('stores nothing from a stream of the wrong length', async () => {
    await expect(storage().put(key('short'), stream(10), 11, 'x')).rejects.toThrow(StorageError);
    await expect(storage().put(key('long'), stream(12), 11, 'x')).rejects.toThrow(StorageError);

    expect(await storage().exists(key('short'))).toBe(false);
    expect(await storage().exists(key('long'))).toBe(false);
  });

  it('never replaces an existing object', async () => {
    const once = key('once');
    await storage().put(once, stream(3), 3, 'x');

    await expect(storage().put(once, stream(5), 5, 'x')).rejects.toThrow(StorageError);
    expect(await buffer(await storage().open(once))).toHaveLength(3);
  });

  it('reports a missing object as absent and refuses to open it', async () => {
    expect(await storage().exists(key('missing'))).toBe(false);
    await expect(storage().open(key('missing'))).rejects.toThrow(StorageError);
  });

  it('refuses keys of any other shape', async () => {
    for (const malformed of [
      '../outside',
      'tickets/../../outside',
      '/etc/passwd',
      'tickets//x',
      'tickets/x/',
      'Tickets/X',
      'tickets/.upload-1.part',
      '',
      'tickets\\x',
    ]) {
      await expect(storage().open(malformed), malformed).rejects.toThrow(StorageError);
      await expect(storage().exists(malformed), malformed).rejects.toThrow(StorageError);
      await expect(storage().delete(malformed), malformed).rejects.toThrow(StorageError);
      await expect(storage().put(malformed, stream(1), 1, 'x'), malformed).rejects.toThrow(
        StorageError,
      );
    }
    await expect(storage().open(null as unknown as string)).rejects.toThrow(StorageError);
  });
}
