package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import lombok.*;

/**
 * A message thread owned by the consumer who opened it. It is not linked to a
 * Call yet; see TRELLO_QUESTIONS Q01.
 */
@Getter
@Setter
@Table("conversation")
public class Conversation {
  @Id
  private UUID id;
  @Version
  private Long version;
  private UUID clientId;
  private String subject;
  private Instant createdAt;
  private Instant updatedAt;
}
