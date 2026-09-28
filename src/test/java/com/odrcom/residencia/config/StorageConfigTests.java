package com.odrcom.residencia.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import com.odrcom.residencia.adapters.storage.LocalFileStorage;
import com.odrcom.residencia.adapters.storage.S3FileStorage;
import com.odrcom.residencia.core.domain.AttachmentLimits;
import com.odrcom.residencia.core.domain.AttachmentMediaType;
import com.odrcom.residencia.core.port.StoragePort;

/** The storage choice and limits fail at startup rather than on an upload. */
class StorageConfigTests {
  @TempDir
  Path root;

  private ApplicationContextRunner runner() {
    return new ApplicationContextRunner()
        .withUserConfiguration(StorageConfig.class)
        .withPropertyValues("residencia.storage.local.root=" + root);
  }

  @Test
  void localDiskIsTheDefault() {
    runner().run(context -> {
      assertThat(context).hasSingleBean(StoragePort.class);
      assertThat(context.getBean(StoragePort.class)).isInstanceOf(LocalFileStorage.class);
      assertThat(context.getBean(AttachmentLimits.class).allowedTypes())
          .containsExactlyInAnyOrder(AttachmentMediaType.values());
    });
  }

  @Test
  void anUnknownStoreLeavesNothingToUploadInto() {
    runner().withPropertyValues("residencia.storage.type=ftp")
        .run(context -> assertThat(context).doesNotHaveBean(StoragePort.class));
  }

  @Test
  void s3NeedsABucketAndBothKeysOrNeither() {
    runner().withPropertyValues("residencia.storage.type=s3")
        .run(context -> assertThat(context).hasFailed()
            .getFailure().rootCause().hasMessageContaining("bucket is required"));
    runner().withPropertyValues("residencia.storage.type=s3", "residencia.storage.s3.bucket=b",
        "residencia.storage.s3.access-key=only-half")
        .run(context -> assertThat(context).hasFailed()
            .getFailure().rootCause().hasMessageContaining("or neither"));
  }

  @Test
  void aTypeTheApplicationCannotRecogniseStopsStartup() {
    runner().withPropertyValues("residencia.storage.allowed-types=image/png,image/svg+xml")
        .run(context -> assertThat(context).hasFailed()
            .getFailure().rootCause().hasMessageContaining("image/svg+xml"));
  }

  @Test
  @EnabledIfEnvironmentVariable(named = "TEST_S3_ENDPOINT", matches = ".+")
  void s3WiresAgainstAReachableBucketAndRefusesAMissingOne() {
    String endpoint = System.getenv("TEST_S3_ENDPOINT");
    String bucket = System.getenv().getOrDefault("TEST_S3_BUCKET", "residencia-test-attachments");
    ApplicationContextRunner s3 = runner().withPropertyValues("residencia.storage.type=s3",
        "residencia.storage.s3.endpoint=" + endpoint,
        "residencia.storage.s3.path-style-access=true",
        "residencia.storage.s3.access-key="
            + System.getenv().getOrDefault("TEST_S3_ACCESS_KEY", "residencia"),
        "residencia.storage.s3.secret-key="
            + System.getenv().getOrDefault("TEST_S3_SECRET_KEY", "residencia-secret"));

    s3.withPropertyValues("residencia.storage.s3.bucket=" + bucket).run(context ->
        assertThat(context.getBean(StoragePort.class)).isInstanceOf(S3FileStorage.class));
    s3.withPropertyValues("residencia.storage.s3.bucket=residencia-no-such-bucket")
        .run(context -> assertThat(context).hasFailed()
            .getFailure().hasStackTraceContaining("residencia-no-such-bucket is not reachable"));
  }
}
