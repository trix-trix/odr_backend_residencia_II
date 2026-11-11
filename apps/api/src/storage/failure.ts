import type { Storage } from './types';

/**
 * A storage error reduced to class names. The originals carry keys, bucket names and filesystem
 * paths in their messages, and the logger walks `cause`, so none is kept.
 */
export class StorageFailure extends Error {
  constructor(summary: string, stack?: string) {
    super(summary);
    this.name = 'StorageFailure';
    this.stack = stack ? `${this.name}: ${summary}\n${stack}` : `${this.name}: ${summary}`;
  }
}

const frames = (error: unknown) =>
  error instanceof Error
    ? error.stack
        ?.split('\n')
        .filter((line) => /^\s+at /.test(line))
        .join('\n')
    : undefined;

function classNames(error: unknown): string {
  const names: string[] = [];
  let cause = error;
  for (let depth = 0; depth < 10 && cause !== undefined && cause !== null; depth++) {
    names.push(cause instanceof Error ? cause.constructor.name : typeof cause);
    cause = cause instanceof Error ? cause.cause : undefined;
  }
  return names.join(' <- ');
}

/** What a storage-originated error may say in a log: class names, never message, key or path. */
export function storageFailure(operation: string, error: unknown): StorageFailure {
  return new StorageFailure(`Storage ${operation} failed (${classNames(error)})`, frames(error));
}

/** Also catches what the local store's routes raise, which no wrapper sees: AWS and fs errors. */
export function storageErrorLog(error: unknown): StorageFailure | null {
  if (error instanceof StorageFailure) {
    return error;
  }
  for (let cause = error, depth = 0; cause instanceof Error && depth < 10; depth++) {
    const fields = cause as unknown as Record<string, unknown>;
    if (typeof fields['syscall'] === 'string' || '$metadata' in fields) {
      return storageFailure('operation', error);
    }
    cause = cause.cause;
  }
  return null;
}

type Operation = 'uploadUrl' | 'downloadUrl' | 'stat' | 'readStart' | 'read' | 'remove';

/** The same storage, with any error it throws replaced by a `StorageFailure`. */
export function guardStorage(storage: Storage): Storage {
  const guard =
    <Name extends Operation>(name: Name) =>
    async (...args: Parameters<Storage[Name]>) => {
      try {
        return await (storage[name] as (...a: unknown[]) => Promise<unknown>).apply(storage, args);
      } catch (error) {
        throw storageFailure(name, error);
      }
    };
  return {
    uploadUrl: guard('uploadUrl'),
    downloadUrl: guard('downloadUrl'),
    stat: guard('stat'),
    readStart: guard('readStart'),
    read: guard('read'),
    remove: guard('remove'),
    ...(storage.routes ? { routes: storage.routes } : {}),
  } as Storage;
}
