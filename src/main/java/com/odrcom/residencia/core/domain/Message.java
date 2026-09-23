package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import lombok.*;

/**
 * One message in a {@link Conversation}.
 *
 * <p>Its own aggregate, keyed by conversation: a chat grows without bound, and
 * Spring Data JDBC would load every message to read the thread and rewrite them
 * all on each send.
 *
 * <p>Attachments are rows in {@link Attachment} pointing here, not the list of
 * strings the scaffolding carried. A bare filename records neither where the
 * bytes are nor who may read them.
 */
@Getter
@Setter
@Table("message")
public class Message {
  @Id
  private UUID id;
  @Version
  private Long version;

  private UUID conversationId;

  private ActorKind authorKind;

  /** Null only for {@link ActorKind#SYSTEM} notices. */
  private UUID authorId;

  private String content;

  private Instant sentAt;

  /** Whether the installation posted this rather than a participant. */
  public boolean isSystemGenerated() {
    return authorKind == ActorKind.SYSTEM;
  }
}
