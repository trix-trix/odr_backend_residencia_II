import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LocalFileStorage } from '../../../src/adapters/storage/local-file-storage';
import { StorageError } from '../../../src/core/errors';
import { storagePortContract, stream } from './storage-contract';

describe('LocalFileStorage', () => {
  let root: string;
  let storage: LocalFileStorage;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'residencia-storage-'));
    storage = new LocalFileStorage(root);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  storagePortContract(
    () => storage,
    (suffix) => `tickets/abc/${suffix}`,
  );

  it('leaves no temporary file behind after a failed write', async () => {
    await expect(storage.put('tickets/abc/short', stream(10), 11, 'x')).rejects.toThrow(
      StorageError,
    );

    const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) =>
      entry.isFile(),
    );
    expect(files).toStrictEqual([]);
  });
});
