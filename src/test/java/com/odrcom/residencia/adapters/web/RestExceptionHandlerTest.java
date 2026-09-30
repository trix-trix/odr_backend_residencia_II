package com.odrcom.residencia.adapters.web;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;

import com.odrcom.residencia.core.port.StoragePort.StorageException;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;

class RestExceptionHandlerTest {
    private final Logger logger = (Logger) LoggerFactory.getLogger(RestExceptionHandler.class);
    private final ListAppender<ILoggingEvent> appender = new ListAppender<>();
    private final RestExceptionHandler handler = new RestExceptionHandler();

    @BeforeEach
    void capture() {
        logger.setLevel(Level.DEBUG);
        appender.start();
        logger.addAppender(appender);
    }

    @AfterEach
    void release() {
        logger.detachAppender(appender);
        appender.stop();
    }

    @Test
    void aStorageFailureAnswers500WithoutTheKeyAndLogsWithoutIt() {
        String key = "tickets/" + UUID.randomUUID() + "/" + UUID.randomUUID();
        var failure = new StorageException("Could not store " + key,
                new IllegalStateException("Attachment bucket residencia-attachments is not reachable"));

        var response = handler.handleStorage(failure);

        assertThat(response.getStatusCode().value()).isEqualTo(500);
        assertThat(response.getBody().message()).doesNotContain("tickets/").doesNotContain(key);
        assertThat(appender.list).isNotEmpty();
        assertThat(appender.list).allSatisfy(event -> {
            assertThat(event.getFormattedMessage())
                    .doesNotContain("tickets/").doesNotContain(key).doesNotContain("residencia-attachments");
            assertThat(event.getThrowableProxy()).isNull();
        });
    }

    @Test
    void aBodyRefusedByTheContainerAnswers413() {
        var response = handler.handleUploadTooLarge(new MaxUploadSizeExceededException(1024));

        assertThat(response.getStatusCode().value()).isEqualTo(413);
    }

    @Test
    void aMissingFilePartAnswers400NamingThePart() {
        var response = handler.handleMissingPart(new MissingServletRequestPartException("file"));

        assertThat(response.getStatusCode().value()).isEqualTo(400);
        assertThat(response.getBody().fieldErrors()).containsKey("file");
    }
}