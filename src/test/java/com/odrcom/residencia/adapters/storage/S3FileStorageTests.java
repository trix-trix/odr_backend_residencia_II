package com.odrcom.residencia.adapters.storage;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import com.odrcom.residencia.core.port.StoragePort;

import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.NoSuchBucketException;
import software.amazon.awssdk.services.s3.model.S3Object;

/**
 * Runs the storage contract against a real S3-compatible store.
 *
 * <p>Needs the Compose {@code s3} profile, so it runs only when
 * {@code TEST_S3_ENDPOINT} is set; see the README. The bucket is created when
 * missing, and each test writes under its own prefix and removes it.
 */
@EnabledIfEnvironmentVariable(named = "TEST_S3_ENDPOINT", matches = ".+")
class S3FileStorageTests extends StoragePortContractTests {
  static final String BUCKET = env("TEST_S3_BUCKET", "residencia-test-attachments");

  private static S3Client client;

  private S3FileStorage storage;
  private String prefix;

  @BeforeAll
  static void connect() {
    client = client();
    try {
      client.headBucket(request -> request.bucket(BUCKET));
    } catch (NoSuchBucketException missing) {
      client.createBucket(request -> request.bucket(BUCKET));
    }
  }

  @BeforeEach
  void setUp() {
    storage = new S3FileStorage(client, BUCKET);
    storage.verifyBucket();
    prefix = "tests/" + UUID.randomUUID();
  }

  @AfterEach
  void removeWhatThisTestWrote() {
    for (S3Object object : client.listObjectsV2Paginator(
        request -> request.bucket(BUCKET).prefix(prefix + "/")).contents()) {
      client.deleteObject(request -> request.bucket(BUCKET).key(object.key()));
    }
  }

  @Override
  StoragePort storage() {
    return storage;
  }

  @Override
  String key(String suffix) {
    return prefix + "/" + suffix;
  }

  @Test
  void aMissingBucketIsReportedBeforeAnyUpload() {
    S3FileStorage nowhere = new S3FileStorage(client, "residencia-no-such-bucket-" + UUID.randomUUID());

    assertThatThrownBy(nowhere::verifyBucket).isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("not reachable");
  }

  static S3Client client() {
    return S3Client.builder()
        .endpointOverride(URI.create(System.getenv("TEST_S3_ENDPOINT")))
        .region(Region.US_EAST_1)
        .forcePathStyle(true)
        .credentialsProvider(StaticCredentialsProvider.create(AwsBasicCredentials.create(
            env("TEST_S3_ACCESS_KEY", "residencia"), env("TEST_S3_SECRET_KEY", "residencia-secret"))))
        .build();
  }

  static String env(String name, String fallback) {
    String value = System.getenv(name);
    return value == null || value.isBlank() ? fallback : value;
  }
}
