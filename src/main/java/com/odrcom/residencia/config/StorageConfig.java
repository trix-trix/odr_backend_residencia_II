package com.odrcom.residencia.config;

import java.net.URI;
import java.util.EnumSet;
import java.util.Set;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.odrcom.residencia.adapters.storage.LocalFileStorage;
import com.odrcom.residencia.adapters.storage.S3FileStorage;
import com.odrcom.residencia.core.domain.AttachmentLimits;
import com.odrcom.residencia.core.domain.AttachmentMediaType;
import com.odrcom.residencia.core.port.StoragePort;

import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3ClientBuilder;

/**
 * Chooses the attachment store and fixes the upload limits.
 *
 * <p>An unknown {@code residencia.storage.type} leaves no {@link StoragePort}
 * at all, so the application fails at startup instead of accepting uploads it
 * has nowhere to put.
 */
@Configuration
@EnableConfigurationProperties(StorageProperties.class)
public class StorageConfig {
  @Bean
  @ConditionalOnProperty(prefix = "residencia.storage", name = "type", havingValue = "local",
      matchIfMissing = true)
  StoragePort localFileStorage(StorageProperties properties) {
    return new LocalFileStorage(properties.getLocal().getRoot());
  }

  @Configuration(proxyBeanMethods = false)
  @ConditionalOnProperty(prefix = "residencia.storage", name = "type", havingValue = "s3")
  static class S3StorageConfig {
    @Bean(destroyMethod = "close")
    S3Client attachmentS3Client(StorageProperties properties) {
      StorageProperties.S3 s3 = properties.getS3();
      S3ClientBuilder builder = S3Client.builder()
          .region(Region.of(s3.getRegion()))
          .forcePathStyle(s3.isPathStyleAccess())
          .credentialsProvider(credentials(s3));
      if (hasText(s3.getEndpoint())) {
        builder.endpointOverride(URI.create(s3.getEndpoint()));
      }
      return builder.build();
    }

    @Bean
    StoragePort s3FileStorage(S3Client attachmentS3Client, StorageProperties properties) {
      String bucket = properties.getS3().getBucket();
      if (!hasText(bucket)) {
        throw new IllegalStateException(
            "residencia.storage.s3.bucket is required when residencia.storage.type is s3");
      }
      S3FileStorage storage = new S3FileStorage(attachmentS3Client, bucket);
      storage.verifyBucket();
      return storage;
    }

    private static AwsCredentialsProvider credentials(StorageProperties.S3 s3) {
      if (hasText(s3.getAccessKey()) != hasText(s3.getSecretKey())) {
        throw new IllegalStateException(
            "Set both residencia.storage.s3.access-key and secret-key, or neither");
      }
      return hasText(s3.getAccessKey())
          ? StaticCredentialsProvider.create(
              AwsBasicCredentials.create(s3.getAccessKey(), s3.getSecretKey()))
          : DefaultCredentialsProvider.builder().build();
    }

    private static boolean hasText(String value) {
      return value != null && !value.isBlank();
    }
  }

  @Bean
  AttachmentLimits attachmentLimits(StorageProperties properties) {
    Set<AttachmentMediaType> allowed = EnumSet.noneOf(AttachmentMediaType.class);
    for (String mimeType : properties.getAllowedTypes()) {
      allowed.add(AttachmentMediaType.fromMimeType(mimeType.strip()).orElseThrow(
          () -> new IllegalStateException("Cannot recognise attachment type " + mimeType
              + "; supported: " + EnumSet.allOf(AttachmentMediaType.class))));
    }
    return new AttachmentLimits(properties.getMaxFileSize().toBytes(),
        properties.getMaxFilesPerTicket(), properties.getMaxTotalSizePerTicket().toBytes(),
        allowed);
  }
}
