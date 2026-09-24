package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import lombok.*;

/**
 * A file filed with a {@link Ticket} or sent with a {@link Message}.
 *
 * <p>This row is metadata only. The bytes live outside the database under
 * {@code storageKey}, reached through a storage adapter that does not exist
 * yet and arrives with the upload endpoint. Media in a {@code BYTEA} column
 * would bloat every backup and, because Spring Data JDBC loads an aggregate
 * whole, would be read from disk whenever anything touched its owner.
 *
 * <p>"Anexar mídia" attaches to the ticket at intake; a reply attaches to its
 * message. Exactly one owner is set, which the database enforces rather than
 * trusting callers to.
 *
 * <p>{@code sha256} is recorded so a stored object can be checked against what
 * was uploaded. It is not a deduplication key: two consumers filing the same
 * photo on unrelated tickets must not share a row, because access follows the
 * owner.
 */
@Getter
@Setter
@Table("attachment")
public class Attachment {
  @Id
  private UUID id;
  @Version
  private Long version;

  /** Set when the file was filed with the ticket itself. */
  private UUID ticketId;

  /** Set when the file was sent with a message. */
  private UUID messageId;

  /** Where the bytes are, in whatever store the adapter fronts. */
  private String storageKey;

  /** As supplied by the uploader; never a path, and never trusted. */
  private String filename;

  private String contentType;

  private long sizeBytes;

  /** Hex SHA-256 of the stored bytes, for integrity checks. */
  private String sha256;

  private ActorKind uploadedByKind;

  private UUID uploadedById;

  private Instant uploadedAt;

  /** Whether this file was filed with the ticket rather than a message. */
  public boolean belongsToTicket() {
    return ticketId != null;
  }

  /** Whether this file was sent inside a conversation. */
  public boolean belongsToMessage() {
    return messageId != null;
  }
}
