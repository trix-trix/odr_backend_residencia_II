import { randomUUID } from 'node:crypto';

import {
  CreateBucketCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createS3Storage } from '../../src/storage/s3';
import type { Storage } from '../../src/storage/types';
import {
  TEST_S3_ACCESS_KEY,
  TEST_S3_BUCKET,
  TEST_S3_ENDPOINT,
  TEST_S3_SECRET_KEY,
} from '../support/environment';
import { type Send, storageContract } from './storage-contract';

// Against a real S3-compatible store (MinIO in Compose). Runs only when
// TEST_S3_ENDPOINT is set.
describe.runIf(TEST_S3_ENDPOINT)('S3 storage', () => {
  const credentials = { accessKeyId: TEST_S3_ACCESS_KEY, secretAccessKey: TEST_S3_SECRET_KEY };
  const config = (bucket: string) => ({
    type: 's3' as const,
    bucket,
    region: 'us-east-1',
    endpoint: TEST_S3_ENDPOINT,
    pathStyle: true,
    credentials,
  });
  const client = new S3Client({
    endpoint: TEST_S3_ENDPOINT,
    region: 'us-east-1',
    forcePathStyle: true,
    credentials,
  });
  const prefix = `tests/${randomUUID()}`;
  let storage: Storage;

  const send: Send = async (url, init) => {
    const response = await fetch(url, {
      method: init.method,
      ...(init.headers ? { headers: init.headers } : {}),
      ...(init.body ? { body: init.body } : {}),
    });
    return {
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: Buffer.from(await response.arrayBuffer()),
    };
  };

  beforeAll(async () => {
    try {
      await client.send(new HeadBucketCommand({ Bucket: TEST_S3_BUCKET }));
    } catch {
      await client.send(new CreateBucketCommand({ Bucket: TEST_S3_BUCKET }));
    }
    storage = await createS3Storage(config(TEST_S3_BUCKET));
  });

  afterAll(async () => {
    const listed = await client.send(
      new ListObjectsV2Command({ Bucket: TEST_S3_BUCKET, Prefix: `${prefix}/` }),
    );
    for (const object of listed.Contents ?? []) {
      await client.send(new DeleteObjectCommand({ Bucket: TEST_S3_BUCKET, Key: object.Key }));
    }
  });

  storageContract(
    () => storage,
    (suffix) => `${prefix}/${suffix}`,
    () => send,
  );

  it('refuses to start against a missing bucket', async () => {
    await expect(
      createS3Storage(config(`residencia-no-such-bucket-${randomUUID()}`)),
    ).rejects.toThrow('not reachable');
  });
});
