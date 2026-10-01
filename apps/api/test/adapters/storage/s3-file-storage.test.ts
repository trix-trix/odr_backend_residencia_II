import { randomUUID } from 'node:crypto';

import {
  CreateBucketCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { S3FileStorage } from '../../../src/adapters/storage/s3-file-storage';
import {
  TEST_S3_ACCESS_KEY,
  TEST_S3_BUCKET,
  TEST_S3_ENDPOINT,
  TEST_S3_SECRET_KEY,
} from '../../support/environment';
import { storagePortContract } from './storage-contract';

/**
 * Runs the storage contract against a real S3-compatible store. Needs the
 * Compose `s3` profile, so it runs only when TEST_S3_ENDPOINT is set. The
 * bucket is created when missing, and each test writes under its own prefix
 * and removes it.
 */
describe.runIf(TEST_S3_ENDPOINT)('S3FileStorage', () => {
  let client: S3Client;
  let storage: S3FileStorage;
  let prefix: string;

  beforeAll(async () => {
    client = new S3Client({
      endpoint: TEST_S3_ENDPOINT,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: { accessKeyId: TEST_S3_ACCESS_KEY, secretAccessKey: TEST_S3_SECRET_KEY },
    });
    try {
      await client.send(new HeadBucketCommand({ Bucket: TEST_S3_BUCKET }));
    } catch {
      await client.send(new CreateBucketCommand({ Bucket: TEST_S3_BUCKET }));
    }
  });

  beforeEach(async () => {
    storage = new S3FileStorage(client, TEST_S3_BUCKET);
    await storage.verifyBucket();
    prefix = `tests/${randomUUID()}`;
  });

  afterEach(async () => {
    const listed = await client.send(
      new ListObjectsV2Command({ Bucket: TEST_S3_BUCKET, Prefix: `${prefix}/` }),
    );
    for (const object of listed.Contents ?? []) {
      await client.send(new DeleteObjectCommand({ Bucket: TEST_S3_BUCKET, Key: object.Key }));
    }
  });

  storagePortContract(
    () => storage,
    (suffix) => `${prefix}/${suffix}`,
  );

  it('reports a missing bucket before any upload', async () => {
    const nowhere = new S3FileStorage(client, `residencia-no-such-bucket-${randomUUID()}`);

    await expect(nowhere.verifyBucket()).rejects.toThrow('not reachable');
  });
});
