package com.odrcom.residencia.config;

import java.util.EnumSet;
import java.util.Set;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.odrcom.residencia.adapters.storage.LocalFileStorage;
import com.odrcom.residencia.core.domain.AttachmentLimits;
import com.odrcom.residencia.core.domain.AttachmentMediaType;
import com.odrcom.residencia.core.port.StoragePort;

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
