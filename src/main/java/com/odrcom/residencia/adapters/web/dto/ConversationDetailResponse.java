package com.odrcom.residencia.adapters.web.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import com.odrcom.residencia.core.domain.Conversation;
import com.odrcom.residencia.core.domain.Message;

public record ConversationDetailResponse(
    UUID id,
    String subject,
    UUID clientId,
    Instant createdAt,
    Instant updatedAt,
    List<MessageResponse> messages) {

  public static ConversationDetailResponse from(Conversation conversation, List<Message> messages) {
    return new ConversationDetailResponse(conversation.getId(), conversation.getSubject(),
        conversation.getClientId(), conversation.getCreatedAt(), conversation.getUpdatedAt(),
        messages.stream().map(MessageResponse::from).toList());
  }
}
