package com.odrcom.residencia.core.service;

import java.io.IOException;
import java.io.InputStream;
import java.io.PushbackInputStream;
import java.io.UncheckedIOException;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import com.odrcom.residencia.core.domain.Actor;
import com.odrcom.residencia.core.domain.Attachment;
import com.odrcom.residencia.core.domain.AttachmentFilename;
import com.odrcom.residencia.core.domain.AttachmentLimits;
import com.odrcom.residencia.core.domain.AttachmentMediaType;
import com.odrcom.residencia.core.domain.Conversation;
import com.odrcom.residencia.core.domain.Message;
import com.odrcom.residencia.core.domain.Permission;
import com.odrcom.residencia.core.domain.Ticket;
import com.odrcom.residencia.core.exception.AttachmentTooLargeException;
import com.odrcom.residencia.core.exception.ConflictException;
import com.odrcom.residencia.core.exception.ForbiddenException;
import com.odrcom.residencia.core.exception.InvalidAttachmentException;
import com.odrcom.residencia.core.exception.NotFoundException;
import com.odrcom.residencia.core.exception.UnsupportedAttachmentTypeException;
import com.odrcom.residencia.core.port.AttachmentRepository;
import com.odrcom.residencia.core.port.ConversationRepository;
import com.odrcom.residencia.core.port.MessageRepository;
import com.odrcom.residencia.core.port.StoragePort;
import com.odrcom.residencia.core.port.TicketRepository;

/**
 * Accepts, lists and serves the files filed with a chamado or sent with a message.
 *
 * <p>Reading follows the chamado: whoever may read it may read every file on it, and
 * whoever may not is told the file does not exist. Writing is narrower. Only the
 * consumer who filed a chamado attaches to it directly (the diagram's "Anexar mídia"),
 * and a file sent in a conversation attaches to a message its own author wrote.
 *
 * <p>Bytes are stored before the row is written, and outside the transaction, so no
 * row lock is held across a slow upload. The row is then written under a lock on the
 * chamado, which is what keeps two concurrent uploads from both passing the
 * per-chamado limits. If anything after the store fails, the stored object is removed.
 * A crash between the two leaves an object with no row; nothing can reach it, and it
 * is garbage for a future sweep to collect.
 *
 * <p>Nothing here logs a filename, a storage key or an exception message: see
 * {@link AttachmentAudit}.
 */
@Service
public class AttachmentService {
  private static final Logger log = LoggerFactory.getLogger(AttachmentService.class);
  private static final String UPLOAD = "upload";
  private static final String DOWNLOAD = "download";

  private final AttachmentRepository attachments;
  private final TicketRepository tickets;
  private final ConversationRepository conversations;
  private final MessageRepository messages;
  private final StoragePort storage;
  private final TicketAccessPolicy access;
  private final AttachmentLimits limits;
  private final TransactionTemplate transactions;
  private final AttachmentAudit audit;

  public AttachmentService(AttachmentRepository attachments, TicketRepository tickets,
                           ConversationRepository conversations, MessageRepository messages, StoragePort storage,
                           TicketAccessPolicy access, AttachmentLimits limits, TransactionTemplate transactions,
                           AttachmentAudit audit) {
    this.attachments = attachments;
    this.tickets = tickets;
    this.conversations = conversations;
    this.messages = messages;
    this.storage = storage;
    this.access = access;
    this.limits = limits;
    this.transactions = transactions;
    this.audit = audit;
  }

  /** Files a document with the chamado itself: "Anexar mídia". */
  public Attachment attachToTicket(Actor actor, UUID ticketId, IncomingFile file) {
    return auditedUpload(actor, ticketId, file, () -> {
      Ticket ticket = readableTicket(actor, ticketId);
      if (!actor.isConsumer() || !actor.can(Permission.TICKET_SUBMIT)) {
        throw new ForbiddenException(
                "Only the consumer who filed a chamado attaches files to it; staff attach to a message");
      }
      requireOpen(ticket);
      return store(actor, ticket, null, null, file);
    });
  }

  /** Attaches a file to a message the caller wrote. */
  public Attachment attachToMessage(Actor actor, UUID messageId, IncomingFile file) {
    return auditedUpload(actor, null, file, () -> {
      MessageContext context = readableMessage(actor, messageId);
      Message message = context.message();
      if (!actor.is(message.getAuthorKind(), message.getAuthorId())) {
        throw new ForbiddenException("Only a message's author attaches files to it");
      }
      Permission reply = actor.isConsumer() ? Permission.TICKET_REPLY : Permission.TICKET_RESPOND;
      if (!actor.can(reply)) {
        throw new ForbiddenException("This account may not reply on a chamado");
      }
      if (!context.conversation().isOpen()) {
        throw new ConflictException("This conversation is closed");
      }
      requireOpen(context.ticket());
      return store(actor, context.ticket(), message.getId(), message.getConversationId(), file);
    });
  }

  /** The files filed with a chamado itself, oldest first. */
  public List<Attachment> listForTicket(Actor actor, UUID ticketId) {
    Ticket ticket = readableTicket(actor, ticketId);
    return attachments.findByTicketIdOrderByUploadedAtAsc(ticket.getId());
  }

  /** The files sent with one message, oldest first. */
  public List<Attachment> listForMessage(Actor actor, UUID messageId) {
    MessageContext context = readableMessage(actor, messageId);
    return attachments.findByMessageIdOrderByUploadedAtAsc(context.message().getId());
  }

  public Attachment get(Actor actor, UUID attachmentId) {
    return readable(actor, attachmentId).attachment();
  }

  /** Opens a readable attachment's bytes. The caller closes the stream. */
  public StoredFile open(Actor actor, UUID attachmentId) {
    ReadableAttachment found;
    try {
      found = readable(actor, attachmentId);
    } catch (RuntimeException exception) {
      audit.rejected(DOWNLOAD, exception, null, attachmentId, kindOf(actor), null);
      throw exception;
    }
    Attachment attachment = found.attachment();
    try {
      InputStream content = storage.open(attachment.getStorageKey());
      audit.downloaded(found.ticketId(), attachment.getId(), kindOf(actor),
              attachment.getSizeBytes());
      return new StoredFile(attachment, content);
    } catch (RuntimeException exception) {
      audit.rejected(DOWNLOAD, exception, found.ticketId(), attachment.getId(), kindOf(actor),
              attachment.getSizeBytes());
      throw exception;
    }
  }

  private Attachment auditedUpload(Actor actor, UUID knownTicketId, IncomingFile file,
                                   Supplier<Attachment> body) {
    try {
      return body.get();
    } catch (RuntimeException exception) {
      audit.rejected(UPLOAD, exception, knownTicketId, null, kindOf(actor), file.size());
      throw exception;
    }
  }

  private Attachment store(Actor actor, Ticket ticket, UUID messageId, UUID conversationId,
                           IncomingFile file) {
    if (file.size() <= 0) {
      throw new InvalidAttachmentException("The file is empty");
    }
    if (file.size() > limits.maxFileBytes()) {
      throw new AttachmentTooLargeException(limits.maxFileBytes());
    }
    // Checked again under the lock; this pass only spares storing a file that
    // would be refused anyway.
    requireRoomFor(ticket.getId(), file.size());

    Attachment attachment = new Attachment();
    attachment.setId(UUID.randomUUID());
    attachment.setTicketId(messageId == null ? ticket.getId() : null);
    attachment.setMessageId(messageId);
    // Derived from identifiers alone, so nothing a client sends reaches a path.
    attachment.setStorageKey("tickets/" + ticket.getId() + "/" + attachment.getId());
    attachment.setSizeBytes(file.size());
    attachment.setUploadedByKind(actor.kind());
    attachment.setUploadedById(actor.id());

    storeBytes(attachment, file);
    Attachment saved;
    try {
      saved = transactions.execute(status -> {
        Ticket locked = tickets.findByIdForUpdate(ticket.getId())
                .orElseThrow(() -> new NotFoundException("Chamado not found"));
        requireOpen(locked);
        if (conversationId != null) {
          requireConversationOpen(conversationId);
        }
        requireRoomFor(locked.getId(), file.size());
        attachment.setUploadedAt(Instant.now());
        return attachments.save(attachment);
      });
    } catch (RuntimeException exception) {
      discard(attachment);
      throw exception;
    }
    audit.uploaded(ticket.getId(), attachment.getId(), kindOf(actor), attachment.getSizeBytes());
    return saved;
  }

  /**
   * Recognises the type from the leading bytes, then streams the whole file into
   * storage while hashing it, so the recorded digest is of what was stored.
   */
  private void storeBytes(Attachment attachment, IncomingFile file) {
    MessageDigest sha256 = sha256();
    try (InputStream raw = file.content().getInputStream();
         PushbackInputStream in = new PushbackInputStream(raw, AttachmentMediaType.SNIFF_LENGTH)) {
      byte[] head = in.readNBytes(AttachmentMediaType.SNIFF_LENGTH);
      AttachmentMediaType type = AttachmentMediaType.sniff(head)
              .filter(limits::allows)
              .orElseThrow(UnsupportedAttachmentTypeException::new);
      in.unread(head);

      attachment.setContentType(type.mimeType());
      attachment.setFilename(AttachmentFilename.sanitize(file.filename(), type));
      storage.put(attachment.getStorageKey(), new DigestInputStream(in, sha256), file.size(),
              type.mimeType());
    } catch (IOException exception) {
      throw new UncheckedIOException("Could not read the upload", exception);
    }
    attachment.setSha256(HexFormat.of().formatHex(sha256.digest()));
  }

  private void requireRoomFor(UUID ticketId, long incomingBytes) {
    if (attachments.countOnTicket(ticketId) >= limits.maxFilesPerTicket()) {
      throw new ConflictException(
              "A chamado may hold at most " + limits.maxFilesPerTicket() + " files");
    }
    if (attachments.totalBytesOnTicket(ticketId) + incomingBytes > limits.maxBytesPerTicket()) {
      throw new ConflictException(
              "A chamado may hold at most " + limits.maxBytesPerTicket() + " bytes of files");
    }
  }

  private static void requireOpen(Ticket ticket) {
    if (!ticket.isOpen()) {
      throw new ConflictException("This chamado is closed");
    }
  }

  /** Rechecked under the chamado's lock, so a conversation closed mid-upload refuses the file. */
  private void requireConversationOpen(UUID conversationId) {
    conversations.findById(conversationId)
            .filter(Conversation::isOpen)
            .orElseThrow(() -> new ConflictException("This conversation is closed"));
  }

  private void discard(Attachment attachment) {
    try {
      storage.delete(attachment.getStorageKey());
    } catch (RuntimeException exception) {
      // Neither the key nor the exception's message is logged: both carry the storage key.
      log.warn("Could not remove the stored object of attachment {} after a failed upload ({})",
              attachment.getId(), exception.getClass().getSimpleName());
    }
  }

  private ReadableAttachment readable(Actor actor, UUID attachmentId) {
    Attachment attachment = attachments.findById(attachmentId)
            .orElseThrow(AttachmentService::attachmentNotFound);
    UUID ticketId = attachment.belongsToTicket()
            ? attachment.getTicketId()
            : ticketIdOfMessage(attachment.getMessageId());
    boolean readable = ticketId != null && tickets.findById(ticketId)
            .filter(ticket -> access.canRead(actor, ticket))
            .isPresent();
    if (!readable) {
      throw attachmentNotFound();
    }
    return new ReadableAttachment(attachment, ticketId);
  }

  /** Someone who may not read a chamado is told it does not exist. */
  private Ticket readableTicket(Actor actor, UUID ticketId) {
    return tickets.findById(ticketId)
            .filter(ticket -> access.canRead(actor, ticket))
            .orElseThrow(() -> new NotFoundException("Chamado not found"));
  }

  private MessageContext readableMessage(Actor actor, UUID messageId) {
    return messages.findById(messageId)
            .flatMap(message -> conversations.findById(message.getConversationId())
                    .flatMap(conversation -> tickets.findById(conversation.getTicketId())
                            .filter(ticket -> access.canRead(actor, ticket))
                            .map(ticket -> new MessageContext(message, conversation, ticket))))
            .orElseThrow(() -> new NotFoundException("Message not found"));
  }

  private UUID ticketIdOfMessage(UUID messageId) {
    return messages.findById(messageId)
            .flatMap(message -> conversations.findById(message.getConversationId()))
            .map(Conversation::getTicketId)
            .orElse(null);
  }

  private static String kindOf(Actor actor) {
    return String.valueOf(actor.kind());
  }

  private static NotFoundException attachmentNotFound() {
    return new NotFoundException("Attachment not found");
  }

  private static MessageDigest sha256() {
    try {
      return MessageDigest.getInstance("SHA-256");
    } catch (NoSuchAlgorithmException exception) {
      throw new IllegalStateException("SHA-256 is required of every Java platform", exception);
    }
  }

  private record MessageContext(Message message, Conversation conversation, Ticket ticket) {
  }

  private record ReadableAttachment(Attachment attachment, UUID ticketId) {
  }
}