import { randomBytes } from 'node:crypto';
import { mkdirSync, realpathSync } from 'node:fs';
import { link, mkdir, open, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';

import { StorageError } from '../../core/errors';
import type { StoragePort } from '../../core/ports/storage';
import { boundedCopy } from './bounded-copy';
import { requireValidKey } from './storage-keys';

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | undefined)?.code;
}

/**
 * Stores attachments as files under one root directory, for development and
 * single-host installations.
 *
 * Each object is written to a temporary file beside its destination and only
 * linked into place once all its bytes are on disk, so a reader never sees half
 * a file and a failed write leaves nothing behind. A hard link fails when the
 * destination exists, so an existing object is never replaced, without a
 * window between checking and moving.
 *
 * Keys come from the application, but a key is still checked twice before it
 * touches the filesystem: once against the shape the application generates,
 * and once by resolving it and confirming the result is inside the root.
 */
export class LocalFileStorage implements StoragePort {
  readonly root: string;

  constructor(root: string) {
    mkdirSync(root, { recursive: true });
    this.root = realpathSync(root);
  }

  /** The content type is not kept: it is on the attachment row, and files carry none. */
  async put(key: string, content: Readable, size: number, _contentType: string): Promise<void> {
    const target = this.resolve(key);
    const directory = path.dirname(target);
    const temporary = path.join(directory, `.upload-${randomBytes(8).toString('hex')}.part`);
    try {
      await mkdir(directory, { recursive: true });
      const handle = await open(temporary, 'wx');
      let written: number;
      try {
        written = await boundedCopy(
          content,
          async (chunk) => {
            await handle.write(chunk);
          },
          size,
        );
        await handle.sync();
      } finally {
        await handle.close();
      }
      if (written !== size) {
        throw new StorageError(`Expected ${size} bytes for ${key} but read ${written}`);
      }
      await link(temporary, target);
    } catch (error) {
      if (error instanceof StorageError) {
        throw error;
      }
      if (errorCode(error) === 'EEXIST') {
        throw new StorageError(`An object already exists under ${key}`, { cause: error });
      }
      throw new StorageError(`Could not store ${key}`, { cause: error });
    } finally {
      // A leftover .part file is inert: no key resolves to it.
      await unlink(temporary).catch(() => undefined);
    }
  }

  async open(key: string): Promise<Readable> {
    const target = this.resolve(key);
    try {
      const handle = await open(target, 'r');
      return handle.createReadStream();
    } catch (error) {
      if (errorCode(error) === 'ENOENT') {
        throw new StorageError(`No object under ${key}`, { cause: error });
      }
      throw new StorageError(`Could not open ${key}`, { cause: error });
    }
  }

  async delete(key: string): Promise<void> {
    const target = this.resolve(key);
    try {
      await unlink(target);
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') {
        throw new StorageError(`Could not delete ${key}`, { cause: error });
      }
    }
  }

  async exists(key: string): Promise<boolean> {
    const target = this.resolve(key);
    try {
      return (await stat(target)).isFile();
    } catch (error) {
      if (errorCode(error) === 'ENOENT') {
        return false;
      }
      throw new StorageError(`Could not check ${key}`, { cause: error });
    }
  }

  private resolve(key: string): string {
    const resolved = path.resolve(this.root, requireValidKey(key));
    if (!resolved.startsWith(this.root + path.sep)) {
      throw new StorageError('Refusing storage key outside the root');
    }
    return resolved;
  }
}
