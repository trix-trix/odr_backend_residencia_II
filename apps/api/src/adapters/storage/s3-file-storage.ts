import { Readable } from 'node:stream';

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  type S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';

import { StorageError } from '../../core/errors';
import type { StoragePort } from '../../core/ports/storage';
import { boundedCopy } from './bounded-copy';
import { requireValidKey } from './storage-keys';

function status(error: unknown): number | undefined {
  return error instanceof S3ServiceException ? error.$metadata.httpStatusCode : undefined;
}

/**
 * Stores attachments as objects in one S3 bucket, or any store speaking the S3
 * API, such as MinIO.
 *
 * An upload is read into memory before it is sent. That checks the stream held
 * exactly the promised number of bytes before anything leaves, and gives the
 * SDK a body it can resend on a retry, which a consumed stream is not. Files
 * are capped by the attachment limits well before memory matters.
 *
 * A PUT is atomic in S3, so no reader ever sees half an object. It is sent with
 * `If-None-Match: *`, so an existing object is never replaced.
 *
 * The bucket is private. Every read goes through the application, which is
 * what applies the access rules and the download headers, so this never hands
 * out a presigned URL.
 */
export class S3FileStorage implements StoragePort {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  /**
   * Fails at startup when the bucket is missing or these credentials cannot
   * reach it, instead of on a consumer's first upload.
   */
  async verifyBucket(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      throw new Error(`Attachment bucket ${this.bucket} is not reachable`, { cause: error });
    }
  }

  async put(key: string, content: Readable, size: number, contentType: string): Promise<void> {
    requireValidKey(key);
    const chunks: Buffer[] = [];
    const written = await boundedCopy(
      content,
      (chunk) => {
        chunks.push(chunk);
        return Promise.resolve();
      },
      size,
    );
    if (written !== size) {
      throw new StorageError(`Expected ${size} bytes for ${key} but read ${written}`);
    }
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: Buffer.concat(chunks, size),
          ContentType: contentType,
          ContentLength: size,
          IfNoneMatch: '*',
        }),
      );
    } catch (error) {
      if (status(error) === 412) {
        throw new StorageError(`An object already exists under ${key}`, { cause: error });
      }
      throw new StorageError(`Could not store ${key}`, { cause: error });
    }
  }

  async open(key: string): Promise<Readable> {
    requireValidKey(key);
    try {
      const response = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      if (!(response.Body instanceof Readable)) {
        throw new StorageError(`No readable body for ${key}`);
      }
      return response.Body;
    } catch (error) {
      if (error instanceof StorageError) {
        throw error;
      }
      if (status(error) === 404) {
        throw new StorageError(`No object under ${key}`, { cause: error });
      }
      throw new StorageError(`Could not open ${key}`, { cause: error });
    }
  }

  async delete(key: string): Promise<void> {
    requireValidKey(key);
    try {
      // S3 reports success for a key that does not exist, as this port requires.
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (error) {
      throw new StorageError(`Could not delete ${key}`, { cause: error });
    }
  }

  async exists(key: string): Promise<boolean> {
    requireValidKey(key);
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch (error) {
      // A HEAD response has no body, so a missing key arrives as a bare 404.
      if (status(error) === 404) {
        return false;
      }
      throw new StorageError(`Could not check ${key}`, { cause: error });
    }
  }
}
