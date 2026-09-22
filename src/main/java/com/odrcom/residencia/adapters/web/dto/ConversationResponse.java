package com.odrcom.residencia.adapters.web.dto;

import java.time.Instant;
import java.util.UUID;

import com.odrcom.residencia.core.domain.Conversation;

public record ConversationResponse(
    UUID id,
    String subject,
    UUID clientId,
    Instant createdAt,
    Instant updatedAt) {

  public static ConversationResponse from(Conversation conversation) {
    return new ConversationResponse(conversation.getId(), conversation.getSubject(),
        conversation.getClientId(), conversation.getCreatedAt(), conversation.getUpdatedAt());
  }
}
