package com.odrcom.residencia.adapters.web.dto;

import java.time.Instant;
import java.util.UUID;

import com.odrcom.residencia.core.domain.Message;

public record MessageResponse(
    UUID id,
    UUID conversationId,
    UUID authorId,
    String content,
    Instant createdAt) {

  public static MessageResponse from(Message message) {
    return new MessageResponse(message.getId(), message.getConversationId(),
        message.getAuthorId(), message.getContent(), message.getCreatedAt());
  }
}
