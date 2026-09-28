package com.odrcom.residencia.adapters.storage;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;

import com.odrcom.residencia.core.port.StoragePort;

import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadBucketRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;

/**
 * Stores attachments as objects in one S3 bucket, or in any store speaking the
 * S3 API, such as MinIO.
 *
 * <p>An upload is spooled to a temporary file before it is sent. The upload
 * stream is read exactly once, so the digest the service computes while this
 * reads it covers every byte, and the SDK can retry a failed request from the
 * file instead of from a stream it has already consumed. The spool also checks
 * that the stream held exactly the promised number of bytes before anything is
 * sent.
 *
 * <p>A PUT is atomic in S3, so no reader ever sees half an object. It is sent
 * with {@code If-None-Match: *}, so an existing object is never replaced.
 *
 * <p>The bucket is private. Every read goes through the application, which is
 * what applies the access rules and the download headers, so this never hands
 * out a presigned URL.
 */
public class S3FileStorage implements StoragePort {
  private static final int PRECONDITION_FAILED = 412;
  private static final int NOT_FOUND = 404;

  private final S3Client client;
  private final String bucket;

  public S3FileStorage(S3Client client, String bucket) {
    this.client = client;
    this.bucket = bucket;
  }

  /**
   * Fails at startup when the bucket is missing or these credentials cannot
   * reach it, instead of on a consumer's first upload.
   */
  public void verifyBucket() {
    try {
      client.headBucket(HeadBucketRequest.builder().bucket(bucket).build());
    } catch (SdkException exception) {
      throw new IllegalStateException("Attachment bucket " + bucket + " is not reachable", exception);
    }
  }

  @Override
  public void put(String key, InputStream content, long size, String contentType) {
    StorageKeys.requireValid(key);
    Path spool = null;
    try {
      spool = Files.createTempFile("residencia-upload-", ".part");
      long written = BoundedCopy.toFile(content, spool, size);
      if (written != size) {
        throw new StorageException("Expected " + size + " bytes for " + key + " but read " + written);
      }
      client.putObject(PutObjectRequest.builder()
          .bucket(bucket)
          .key(key)
          .contentType(contentType)
          .contentLength(size)
          .ifNoneMatch("*")
          .build(), RequestBody.fromFile(spool));
    } catch (S3Exception exception) {
      if (exception.statusCode() == PRECONDITION_FAILED) {
        throw new StorageException("An object already exists under " + key, exception);
      }
      throw new StorageException("Could not store " + key, exception);
    } catch (SdkException | IOException exception) {
      throw new StorageException("Could not store " + key, exception);
    } finally {
      deleteQuietly(spool);
    }
  }

  @Override
  public InputStream open(String key) {
    StorageKeys.requireValid(key);
    try {
      return client.getObject(GetObjectRequest.builder().bucket(bucket).key(key).build());
    } catch (NoSuchKeyException exception) {
      throw new StorageException("No object under " + key, exception);
    } catch (SdkException exception) {
      throw new StorageException("Could not open " + key, exception);
    }
  }

  @Override
  public void delete(String key) {
    StorageKeys.requireValid(key);
    try {
      // S3 reports success for a key that does not exist, as this port requires.
      client.deleteObject(DeleteObjectRequest.builder().bucket(bucket).key(key).build());
    } catch (SdkException exception) {
      throw new StorageException("Could not delete " + key, exception);
    }
  }

  @Override
  public boolean exists(String key) {
    StorageKeys.requireValid(key);
    try {
      client.headObject(HeadObjectRequest.builder().bucket(bucket).key(key).build());
      return true;
    } catch (NoSuchKeyException exception) {
      return false;
    } catch (S3Exception exception) {
      // A HEAD response has no body, so a missing key can arrive as a bare 404.
      if (exception.statusCode() == NOT_FOUND) {
        return false;
      }
      throw new StorageException("Could not check " + key, exception);
    } catch (SdkException exception) {
      throw new StorageException("Could not check " + key, exception);
    }
  }

  private static void deleteQuietly(Path path) {
    if (path == null) {
      return;
    }
    try {
      Files.deleteIfExists(path);
    } catch (IOException ignored) {
      // A leftover spool file in the temp directory holds no key and is inert.
    }
  }
}
