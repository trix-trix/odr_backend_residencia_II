import { S3Client } from '@aws-sdk/client-s3';

import type { StorageConfig } from '../../config';
import type { StoragePort } from '../../core/ports/storage';
import { LocalFileStorage } from './local-file-storage';
import { S3FileStorage } from './s3-file-storage';

/**
 * Builds the configured store. For S3 the bucket is checked now, so a missing
 * or unreachable bucket stops startup instead of a consumer's first upload.
 */
export async function createStorage(config: StorageConfig): Promise<StoragePort> {
  if (config.type === 'local') {
    return new LocalFileStorage(config.root);
  }
  const client = new S3Client({
    region: config.region,
    forcePathStyle: config.pathStyle,
    ...(config.endpoint ? { endpoint: config.endpoint } : {}),
    ...(config.credentials ? { credentials: config.credentials } : {}),
  });
  const storage = new S3FileStorage(client, config.bucket);
  await storage.verifyBucket();
  return storage;
}

export { LocalFileStorage, S3FileStorage };
