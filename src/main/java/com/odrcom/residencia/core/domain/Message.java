package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import lombok.*;

/**
 * A single message inside a Conversation. Messages are their own aggregate so
 * that posting one is a single insert instead of a rewrite of the whole thread.
 * Attachments are omitted until storage and access rules are agreed (Q08).
 */
@Getter
@Setter
@Table("conversation_message")
public class Message {
  @Id
  private UUID id;
  @Version
  private Long version;
  private UUID conversationId;
  private UUID authorId;
  private String content;
  private Instant createdAt;
}
