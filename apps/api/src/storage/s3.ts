import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import type { StorageConfig } from '../config';
import { attachmentDisposition } from '../lib/content-disposition';
import { type Storage, requireValidKey } from './types';

// AWS S3, Cloudflare R2, MinIO, or anything speaking the S3 API. The bucket
// stays private: clients only ever hold short-lived signed URLs.

const statusOf = (error: unknown) =>
  error instanceof S3ServiceException ? error.$metadata.httpStatusCode : undefined;

/** Fails when the bucket is missing or unreachable, so a bad config stops startup. */
export async function createS3Storage(
  config: Extract<StorageConfig, { type: 's3' }>,
): Promise<Storage> {
  const client = new S3Client({
    region: config.region,
    forcePathStyle: config.pathStyle,
    // Newer SDKs add checksum headers by default; presigned uploads cannot
    // know the body's checksum, and R2 rejects some of them.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    ...(config.endpoint ? { endpoint: config.endpoint } : {}),
    ...(config.credentials ? { credentials: config.credentials } : {}),
  });
  const Bucket = config.bucket;
  try {
    await client.send(new HeadBucketCommand({ Bucket }));
  } catch (error) {
    throw new Error(`Attachment bucket ${Bucket} is not reachable`, { cause: error });
  }

  return {
    async uploadUrl(key, file, ttlSeconds) {
      const command = new PutObjectCommand({
        Bucket,
        Key: requireValidKey(key),
        ContentType: file.contentType,
        ContentLength: file.size,
        IfNoneMatch: '*',
      });
      // Signing these headers is what makes the URL strict: a different type
      // or size, or an existing object, fails at the store.
      const url = await getSignedUrl(client, command, {
        expiresIn: ttlSeconds,
        signableHeaders: new Set(['content-type', 'content-length', 'if-none-match']),
      });
      return {
        url,
        method: 'PUT',
        headers: { 'Content-Type': file.contentType, 'If-None-Match': '*' },
        expiresAt: new Date(Date.now() + ttlSeconds * 1000),
      };
    },
    downloadUrl(key, file, ttlSeconds) {
      const command = new GetObjectCommand({
        Bucket,
        Key: requireValidKey(key),
        ResponseContentType: file.contentType,
        ResponseContentDisposition: attachmentDisposition(file.filename),
        ResponseCacheControl: 'no-store, private',
      });
      return getSignedUrl(client, command, { expiresIn: ttlSeconds });
    },
    async stat(key) {
      try {
        const head = await client.send(
          new HeadObjectCommand({ Bucket, Key: requireValidKey(key) }),
        );
        return { size: head.ContentLength ?? 0 };
      } catch (error) {
        if (statusOf(error) === 404) {
          return null;
        }
        throw error;
      }
    },
    async readStart(key, length) {
      const object = await client.send(
        new GetObjectCommand({ Bucket, Key: requireValidKey(key), Range: `bytes=0-${length - 1}` }),
      );
      return object.Body instanceof Readable ? buffer(object.Body) : Buffer.alloc(0);
    },
    async read(key) {
      const object = await client.send(new GetObjectCommand({ Bucket, Key: requireValidKey(key) }));
      if (!(object.Body instanceof Readable)) {
        throw new Error(`No readable body for ${key}`);
      }
      return object.Body;
    },
    async remove(key) {
      // S3 reports success for a missing key, which is what we want.
      await client.send(new DeleteObjectCommand({ Bucket, Key: requireValidKey(key) }));
    },
  };
}
