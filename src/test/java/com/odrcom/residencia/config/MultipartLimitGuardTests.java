package com.odrcom.residencia.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class MultipartLimitGuardTests {
    @TempDir
    Path root;

    private ApplicationContextRunner runner() {
        return new ApplicationContextRunner()
                .withUserConfiguration(StorageConfig.class, MultipartLimitGuard.class)
                .withPropertyValues("residencia.storage.local.root=" + root);
    }

    @Test
    void theShippedDefaultsStart() {
        runner().withPropertyValues("residencia.storage.max-file-size=10MB",
                        "spring.servlet.multipart.max-file-size=10MB",
                        "spring.servlet.multipart.max-request-size=11MB")
                .run(context -> assertThat(context).hasNotFailed());
    }

    @Test
    void aRequestCeilingBelowTheFileLimitStopsStartup() {
        runner().withPropertyValues("residencia.storage.max-file-size=20MB",
                        "spring.servlet.multipart.max-file-size=20MB",
                        "spring.servlet.multipart.max-request-size=11MB")
                .run(context -> assertThat(context).hasFailed().getFailure().rootCause()
                        .hasMessageContaining("spring.servlet.multipart.max-request-size"));
    }

    @Test
    void aRequestCeilingEqualToTheFileLimitLeavesNoRoomForTheEnvelope() {
        runner().withPropertyValues("residencia.storage.max-file-size=10MB",
                        "spring.servlet.multipart.max-file-size=10MB",
                        "spring.servlet.multipart.max-request-size=10MB")
                .run(context -> assertThat(context).hasFailed().getFailure().rootCause()
                        .hasMessageContaining("multipart envelope"));
    }

    @Test
    void aFileCeilingBelowTheFileLimitStopsStartup() {
        runner().withPropertyValues("residencia.storage.max-file-size=10MB",
                        "spring.servlet.multipart.max-file-size=5MB",
                        "spring.servlet.multipart.max-request-size=11MB")
                .run(context -> assertThat(context).hasFailed().getFailure().rootCause()
                        .hasMessageContaining("spring.servlet.multipart.max-file-size"));
    }

    @Test
    void unlimitedContainerCeilingsAreAccepted() {
        runner().withPropertyValues("residencia.storage.max-file-size=10MB",
                        "spring.servlet.multipart.max-file-size=-1",
                        "spring.servlet.multipart.max-request-size=-1")
                .run(context -> assertThat(context).hasNotFailed());
    }
}
