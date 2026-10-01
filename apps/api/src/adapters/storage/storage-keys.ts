import { StorageError } from '../../core/errors';

/** Lowercase segments of letters, digits and hyphens, joined by slashes. */
const KEY = /^[a-z0-9-]+(\/[a-z0-9-]+)*$/;

/**
 * The one shape of storage key every adapter accepts. The application only
 * ever generates lowercase identifiers joined by slashes, so anything else
 * (dots, empty segments, a leading slash) is refused before it reaches a
 * filesystem or a bucket, whatever that store would have made of it.
 */
export function requireValidKey(key: string | null | undefined): string {
  if (typeof key !== 'string' || !KEY.test(key)) {
    throw new StorageError('Refusing malformed storage key');
  }
  return key;
}
