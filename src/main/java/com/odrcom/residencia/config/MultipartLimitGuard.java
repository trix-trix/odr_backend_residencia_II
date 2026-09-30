package com.odrcom.residencia.config;

import org.springframework.beans.factory.InitializingBean;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.util.unit.DataSize;

/**
 * Refuses to start when the container would reject an upload the application says
 * it accepts.
 *
 * <p>{@code spring.servlet.multipart} limits are enforced before any handler runs, so
 * a ceiling below {@code residencia.storage.max-file-size} would answer every large
 * upload with a generic 413 instead of the precise error the service gives. A
 * negative value means unlimited, as it does for the container.
 */
@Configuration
public class MultipartLimitGuard {
    /** Room for the multipart part headers around the file itself. */
    static final DataSize ENVELOPE_ALLOWANCE = DataSize.ofKilobytes(16);

    private static final DataSize BOOT_DEFAULT_FILE_LIMIT = DataSize.ofMegabytes(1);
    private static final DataSize BOOT_DEFAULT_REQUEST_LIMIT = DataSize.ofMegabytes(10);

    @Bean
    InitializingBean multipartLimitCheck(StorageProperties storage, Environment environment) {
        return () -> {
            Binder binder = Binder.get(environment);
            DataSize fileLimit = binder.bind("spring.servlet.multipart.max-file-size", DataSize.class)
                    .orElse(BOOT_DEFAULT_FILE_LIMIT);
            DataSize requestLimit = binder.bind("spring.servlet.multipart.max-request-size", DataSize.class)
                    .orElse(BOOT_DEFAULT_REQUEST_LIMIT);
            DataSize maxFile = storage.getMaxFileSize();

            require("spring.servlet.multipart.max-file-size", fileLimit, maxFile);
            require("spring.servlet.multipart.max-request-size", requestLimit,
                    DataSize.ofBytes(maxFile.toBytes() + ENVELOPE_ALLOWANCE.toBytes()));
        };
    }

    private static void require(String property, DataSize configured, DataSize needed) {
        if (configured.toBytes() >= 0 && configured.toBytes() < needed.toBytes()) {
            throw new IllegalStateException(property + " (" + configured.toBytes()
                    + " bytes) must be at least " + needed.toBytes()
                    + " bytes: residencia.storage.max-file-size plus room for the multipart envelope");
        }
    }
}