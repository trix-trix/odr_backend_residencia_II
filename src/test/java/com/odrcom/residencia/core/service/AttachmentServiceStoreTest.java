package com.odrcom.residencia.core.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.EnumSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.odrcom.residencia.core.domain.AccessScope;
import com.odrcom.residencia.core.domain.Actor;
import com.odrcom.residencia.core.domain.ActorKind;
import com.odrcom.residencia.core.domain.Attachment;
import com.odrcom.residencia.core.domain.AttachmentLimits;
import com.odrcom.residencia.core.domain.AttachmentMediaType;
import com.odrcom.residencia.core.domain.Conversation;
import com.odrcom.residencia.core.domain.Message;
import com.odrcom.residencia.core.domain.Permission;
import com.odrcom.residencia.core.domain.Ticket;
import com.odrcom.residencia.core.exception.AttachmentTooLargeException;
import com.odrcom.residencia.core.exception.ConflictException;
import com.odrcom.residencia.core.exception.InvalidAttachmentException;
import com.odrcom.residencia.core.exception.UnsupportedAttachmentTypeException;
import com.odrcom.residencia.core.port.AttachmentRepository;
import com.odrcom.residencia.core.port.ConversationRepository;
import com.odrcom.residencia.core.port.MessageRepository;
import com.odrcom.residencia.core.port.StoragePort;
import com.odrcom.residencia.core.port.StoragePort.StorageException;
import com.odrcom.residencia.core.port.TicketRepository;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;

class AttachmentServiceStoreTest {
    private static final byte[] PNG_MAGIC = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};
    private static final long MAX_FILE = 1024;
    private static final int MAX_FILES = 3;
    private static final long MAX_TOTAL = 4096;

    private final AttachmentRepository attachments = mock(AttachmentRepository.class);
    private final TicketRepository tickets = mock(TicketRepository.class);
    private final ConversationRepository conversations = mock(ConversationRepository.class);
    private final MessageRepository messages = mock(MessageRepository.class);
    private final InMemoryStorage storage = new InMemoryStorage();
    private final AttachmentLimits limits =
            new AttachmentLimits(MAX_FILE, MAX_FILES, MAX_TOTAL, EnumSet.allOf(AttachmentMediaType.class));
    private final TransactionTemplate transactions =
            new TransactionTemplate(mock(PlatformTransactionManager.class));

    private final AttachmentService service = new AttachmentService(attachments, tickets,
            conversations, messages, storage, new TicketAccessPolicy(), limits, transactions,
            new AttachmentAudit());

    private final UUID ownerId = UUID.randomUUID();
    private final UUID ticketId = UUID.randomUUID();
    private final UUID conversationId = UUID.randomUUID();
    private final UUID messageId = UUID.randomUUID();

    private final Actor owner = new Actor(ActorKind.CONSUMER, ownerId, AccessScope.SELF,
            Set.of(Permission.TICKET_SUBMIT, Permission.TICKET_VIEW_OWN, Permission.TICKET_REPLY), null);

    private final Ticket ticket = mock(Ticket.class);
    private final Conversation conversation = mock(Conversation.class);
    private final Message message = mock(Message.class);

    private final ListAppender<ILoggingEvent> appender = new ListAppender<>();

    @BeforeEach
    void wire() {
        when(ticket.getId()).thenReturn(ticketId);
        when(ticket.getConsumerId()).thenReturn(ownerId);
        when(ticket.isOpen()).thenReturn(true);
        when(tickets.findById(ticketId)).thenReturn(Optional.of(ticket));
        when(tickets.findByIdForUpdate(ticketId)).thenReturn(Optional.of(ticket));

        when(conversation.getTicketId()).thenReturn(ticketId);
        when(conversation.isOpen()).thenReturn(true);
        when(conversations.findById(conversationId)).thenReturn(Optional.of(conversation));

        when(message.getId()).thenReturn(messageId);
        when(message.getConversationId()).thenReturn(conversationId);
        when(message.getAuthorKind()).thenReturn(ActorKind.CONSUMER);
        when(message.getAuthorId()).thenReturn(ownerId);
        when(messages.findById(messageId)).thenReturn(Optional.of(message));

        when(attachments.save(any())).thenAnswer(call -> call.getArgument(0));

        appender.start();
        ((Logger) LoggerFactory.getLogger(AttachmentAudit.LOGGER_NAME)).addAppender(appender);
        ((Logger) LoggerFactory.getLogger(AttachmentService.class)).addAppender(appender);
    }

    @AfterEach
    void release() {
        ((Logger) LoggerFactory.getLogger(AttachmentAudit.LOGGER_NAME)).detachAppender(appender);
        ((Logger) LoggerFactory.getLogger(AttachmentService.class)).detachAppender(appender);
        appender.stop();
    }

    @Test
    void anIntakeFileIsRecordedFromItsBytesUnderAKeyBuiltFromIdentifiers() throws Exception {
        byte[] bytes = pngOf(200);

        Attachment saved = service.attachToTicket(owner, ticketId, file("../../programa.exe", bytes));

        assertThat(saved.getStorageKey()).isEqualTo("tickets/" + ticketId + "/" + saved.getId());
        assertThat(saved.getFilename()).isEqualTo("programa.exe.png");
        assertThat(saved.getContentType()).isEqualTo("image/png");
        assertThat(saved.getSizeBytes()).isEqualTo(200);
        assertThat(saved.getSha256()).isEqualTo(sha256(bytes));
        assertThat(saved.getTicketId()).isEqualTo(ticketId);
        assertThat(saved.getMessageId()).isNull();
        assertThat(storage.bytes(saved.getStorageKey())).isEqualTo(bytes);
    }

    @Test
    void aMessageFileBelongsToTheMessageAloneAndCarriesNoTicketId() {
        Attachment saved = service.attachToMessage(owner, messageId, file("prova.png", pngOf(50)));

        assertThat(saved.getMessageId()).isEqualTo(messageId);
        assertThat(saved.getTicketId()).isNull();
        assertThat(saved.getStorageKey()).startsWith("tickets/" + ticketId + "/");
    }

    @ParameterizedTest
    @ValueSource(strings = {"<!DOCTYPE html><html><body>", "<svg xmlns=\"http://www.w3.org/2000/svg\">",
            "<?xml version=\"1.0\"?><a/>", "<script>alert(1)</script>", "MZ\u0090\u0000\u0003\u0000\u0000\u0000\u0004"})
    void aFileThatIsNotAnAcceptedTypeIsRefusedWhateverItIsCalledAndNothingIsStored(String content) {
        byte[] bytes = content.getBytes(StandardCharsets.ISO_8859_1);

        assertThatThrownBy(() -> service.attachToTicket(owner, ticketId, file("inocente.png", bytes)))
                .isInstanceOf(UnsupportedAttachmentTypeException.class);

        assertThat(storage.isEmpty()).isTrue();
        verify(attachments, never()).save(any());
    }

    @Test
    void aPngWithHtmlAfterItsHeaderIsStoredAndServedAsPngOnly() {
        byte[] polyglot = concat(pngOf(16), "<script>alert(1)</script>".getBytes(StandardCharsets.US_ASCII));

        Attachment saved = service.attachToTicket(owner, ticketId, file("x.html", polyglot));

        assertThat(saved.getContentType()).isEqualTo("image/png");
        assertThat(saved.getFilename()).isEqualTo("x.html.png");
    }

    @Test
    void anEmptyFileIsRefused() {
        IncomingFile empty = new IncomingFile("vazio.png", 0, () -> new ByteArrayInputStream(new byte[0]));

        assertThatThrownBy(() -> service.attachToTicket(owner, ticketId, empty))
                .isInstanceOf(InvalidAttachmentException.class);
        assertThat(storage.isEmpty()).isTrue();
    }

    @Test
    void aFileAtTheLimitIsAcceptedAndOneByteOverIsRefused() {
        Attachment accepted = service.attachToTicket(owner, ticketId, file("a.png", pngOf((int) MAX_FILE)));
        assertThat(accepted.getSizeBytes()).isEqualTo(MAX_FILE);

        assertThatThrownBy(() -> service.attachToTicket(owner, ticketId, file("b.png", pngOf((int) MAX_FILE + 1))))
                .isInstanceOf(AttachmentTooLargeException.class);
    }

    @Test
    void aChamadoHoldingTheMaximumNumberOfFilesRefusesBeforeStoring() {
        when(attachments.countOnTicket(ticketId)).thenReturn((long) MAX_FILES);

        assertThatThrownBy(() -> service.attachToTicket(owner, ticketId, file("a.png", pngOf(20))))
                .isInstanceOf(ConflictException.class);
        assertThat(storage.isEmpty()).isTrue();
    }

    @Test
    void theSumOfSizesIsLimitedToo() {
        when(attachments.totalBytesOnTicket(ticketId)).thenReturn(MAX_TOTAL - 100);

        assertThatThrownBy(() -> service.attachToTicket(owner, ticketId, file("a.png", pngOf(200))))
                .isInstanceOf(ConflictException.class);
        assertThat(storage.isEmpty()).isTrue();
    }

    @Test
    void theLimitsAreCheckedAgainUnderTheLockAndTheStoredObjectIsRemoved() {
        // Room when first checked, none by the time the row lock is held: another upload won.
        when(attachments.countOnTicket(ticketId)).thenReturn(0L, (long) MAX_FILES);

        assertThatThrownBy(() -> service.attachToTicket(owner, ticketId, file("a.png", pngOf(20))))
                .isInstanceOf(ConflictException.class);

        assertThat(storage.isEmpty()).isTrue();
        verify(attachments, never()).save(any());
    }

    @Test
    void aChamadoClosedWhileTheFileWasUploadingRefusesItAndRemovesTheObject() {
        when(ticket.isOpen()).thenReturn(true, false);

        assertThatThrownBy(() -> service.attachToTicket(owner, ticketId, file("a.png", pngOf(20))))
                .isInstanceOf(ConflictException.class);

        assertThat(storage.isEmpty()).isTrue();
    }

    @Test
    void aConversationClosedWhileTheFileWasUploadingRefusesItAndRemovesTheObject() {
        when(conversation.isOpen()).thenReturn(true, false);

        assertThatThrownBy(() -> service.attachToMessage(owner, messageId, file("a.png", pngOf(20))))
                .isInstanceOf(ConflictException.class);

        assertThat(storage.isEmpty()).isTrue();
        verify(attachments, never()).save(any());
    }

    @Test
    void aFailedInsertRemovesTheStoredObject() {
        doThrow(new IllegalStateException("db down")).when(attachments).save(any());

        assertThatThrownBy(() -> service.attachToTicket(owner, ticketId, file("a.png", pngOf(20))))
                .isInstanceOf(IllegalStateException.class);

        assertThat(storage.isEmpty()).isTrue();
    }

    @Test
    void aStorageFailureIsNotSwallowedAndNoRowIsWritten() {
        storage.failOnPut = true;

        assertThatThrownBy(() -> service.attachToTicket(owner, ticketId, file("a.png", pngOf(20))))
                .isInstanceOf(StorageException.class);

        verify(attachments, never()).save(any());
    }

    @Test
    void theSameContentUploadedTwiceMakesTwoAttachmentsWithTheSameDigest() {
        byte[] bytes = pngOf(64);

        Attachment first = service.attachToTicket(owner, ticketId, file("a.png", bytes));
        Attachment second = service.attachToTicket(owner, ticketId, file("a.png", bytes));

        assertThat(second.getId()).isNotEqualTo(first.getId());
        assertThat(second.getStorageKey()).isNotEqualTo(first.getStorageKey());
        assertThat(second.getSha256()).isEqualTo(first.getSha256());
    }

    @Test
    void nothingLoggedDuringAnUploadNamesTheFileOrTheKeyEvenWhenCleanupFails() {
        doThrow(new IllegalStateException("db down")).when(attachments).save(any());
        storage.failOnDelete = true;
        byte[] pdf = "%PDF-1.7\n1 0 obj\n".getBytes(StandardCharsets.US_ASCII);

        assertThatThrownBy(() -> service.attachToTicket(owner, ticketId, file("joao-silva-assedio.pdf", pdf)))
                .isInstanceOf(IllegalStateException.class);

        assertThat(appender.list).isNotEmpty();
        assertThat(appender.list).allSatisfy(event -> {
            assertThat(event.getFormattedMessage())
                    .doesNotContain("joao-silva").doesNotContain("assedio").doesNotContain("tickets/");
            assertThat(event.getThrowableProxy()).isNull();
        });
    }

    @Test
    void aSuccessfulUploadIsLoggedWithIdentifiersOnly() {
        Attachment saved = service.attachToTicket(owner, ticketId, file("joao-silva-assedio.png", pngOf(30)));

        List<String> lines = appender.list.stream().map(ILoggingEvent::getFormattedMessage).toList();
        assertThat(lines).anySatisfy(line -> assertThat(line)
                .contains("action=upload", "result=CREATED", "ticketId=" + ticketId,
                        "attachmentId=" + saved.getId(), "actor=CONSUMER", "size=30"));
        assertThat(lines).allSatisfy(line -> assertThat(line)
                .doesNotContain("joao-silva").doesNotContain("tickets/"));
    }

    private static IncomingFile file(String name, byte[] bytes) {
        return new IncomingFile(name, bytes.length, () -> new ByteArrayInputStream(bytes));
    }

    private static byte[] pngOf(int size) {
        byte[] bytes = new byte[Math.max(size, PNG_MAGIC.length)];
        System.arraycopy(PNG_MAGIC, 0, bytes, 0, PNG_MAGIC.length);
        return bytes;
    }

    private static byte[] concat(byte[] first, byte[] second) {
        byte[] out = new byte[first.length + second.length];
        System.arraycopy(first, 0, out, 0, first.length);
        System.arraycopy(second, 0, out, first.length, second.length);
        return out;
    }

    private static String sha256(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }

    /** Behaves like the real adapters: exact length, never replaces, delete of a missing key is fine. */
    private static final class InMemoryStorage implements StoragePort {
        private final Map<String, byte[]> objects = new ConcurrentHashMap<>();
        boolean failOnPut;
        boolean failOnDelete;

        @Override
        public void put(String key, InputStream content, long size, String contentType) {
            if (failOnPut) {
                throw new StorageException("Could not store " + key);
            }
            try {
                byte[] data = content.readAllBytes();
                if (data.length != size) {
                    throw new StorageException("Expected " + size + " bytes for " + key + " but read " + data.length);
                }
                if (objects.putIfAbsent(key, data) != null) {
                    throw new StorageException("An object already exists under " + key);
                }
            } catch (IOException exception) {
                throw new StorageException("Could not store " + key, exception);
            }
        }

        @Override
        public InputStream open(String key) {
            byte[] data = objects.get(key);
            if (data == null) {
                throw new StorageException("No object under " + key);
            }
            return new ByteArrayInputStream(data);
        }

        @Override
        public void delete(String key) {
            if (failOnDelete) {
                throw new StorageException("Could not delete " + key);
            }
            objects.remove(key);
        }

        @Override
        public boolean exists(String key) {
            return objects.containsKey(key);
        }

        byte[] bytes(String key) {
            return objects.get(key);
        }

        boolean isEmpty() {
            return objects.isEmpty();
        }
    }
}