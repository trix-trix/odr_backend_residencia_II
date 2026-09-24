package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import lombok.*;

/**
 * A thread of {@link Message}s about one {@link Ticket}.
 *
 * <p>The diagram calls this a conversa. It was called {@code Session} in the
 * scaffolding, which collided with the Redis-backed security session that has
 * nothing to do with it; the name here is the diagram's own.
 *
 * <p>A ticket has at most one conversation per {@link ConversationType}, so
 * mediation messages stay separable from the ordinary thread.
 *
 * <p>Participants are not listed here. They follow from the ticket — its
 * consumer and its assignee — and inventing a membership table before the
 * access rules exist would be guessing at the answer. Message authorship is
 * recorded on each message, which is what a reader actually needs.
 */
@Getter
@Setter
@Table("conversation")
public class Conversation {
  @Id
  private UUID id;
  @Version
  private Long version;

  private UUID ticketId;

  private ConversationType type;

  private Instant openedAt;

  /** Set when the thread stops accepting messages. */
  private Instant closedAt;

  /** Whether new messages may still be posted. */
  public boolean isOpen() {
    return closedAt == null;
  }
}
