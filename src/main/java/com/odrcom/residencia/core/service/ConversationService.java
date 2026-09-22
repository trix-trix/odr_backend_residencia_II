package com.odrcom.residencia.core.service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.odrcom.residencia.core.domain.Conversation;
import com.odrcom.residencia.core.domain.Message;
import com.odrcom.residencia.core.domain.UserRole;
import com.odrcom.residencia.core.exception.NotFoundException;
import com.odrcom.residencia.core.port.ConversationRepository;
import com.odrcom.residencia.core.port.MessageRepository;

/**
 * Conversation and message operations. Access is limited to the owning consumer
 * and to ADMIN; per-sector and per-case participants are still undefined (Q03).
 * Actors are passed as id and role so that this layer stays free of the web and
 * security adapters.
 */
@Service
public class ConversationService {
  private final ConversationRepository conversations;
  private final MessageRepository messages;

  public ConversationService(ConversationRepository conversations, MessageRepository messages) {
    this.conversations = conversations;
    this.messages = messages;
  }

  public Conversation open(UUID clientId, String subject) {
    Instant now = Instant.now();
    Conversation conversation = new Conversation();
    conversation.setId(UUID.randomUUID());
    conversation.setClientId(clientId);
    conversation.setSubject(subject.strip());
    conversation.setCreatedAt(now);
    conversation.setUpdatedAt(now);
    return conversations.save(conversation);
  }

  public List<Conversation> listOwnedBy(UUID actorId) {
    return conversations.findByClientIdOrderByUpdatedAtDesc(actorId);
  }

  public Conversation read(UUID id, UUID actorId, UserRole actorRole) {
    return authorize(id, actorId, actorRole);
  }

  /** A conversation together with its messages, authorized once. */
  public record ConversationThread(Conversation conversation, List<Message> messages) {
  }

  public ConversationThread readThread(UUID id, UUID actorId, UserRole actorRole) {
    Conversation conversation = authorize(id, actorId, actorRole);
    return new ConversationThread(conversation, messages.findByConversationIdOrderByCreatedAtAsc(id));
  }

  public Conversation rename(UUID id, String subject, UUID actorId, UserRole actorRole) {
    Conversation conversation = authorize(id, actorId, actorRole);
    conversation.setSubject(subject.strip());
    conversation.setUpdatedAt(Instant.now());
    return conversations.save(conversation);
  }

  public void delete(UUID id, UUID actorId, UserRole actorRole) {
    // conversation_message declares ON DELETE CASCADE, so the thread goes with it.
    conversations.delete(authorize(id, actorId, actorRole));
  }

  public List<Message> messagesOf(UUID conversationId, UUID actorId, UserRole actorRole) {
    authorize(conversationId, actorId, actorRole);
    return messages.findByConversationIdOrderByCreatedAtAsc(conversationId);
  }

  @Transactional
  public Message post(UUID conversationId, String content, UUID actorId, UserRole actorRole) {
    Conversation conversation = authorize(conversationId, actorId, actorRole);
    Instant now = Instant.now();
    Message message = new Message();
    message.setId(UUID.randomUUID());
    message.setConversationId(conversationId);
    message.setAuthorId(actorId);
    message.setContent(content.strip());
    message.setCreatedAt(now);
    Message saved = messages.save(message);
    // Keep the thread ordered by activity for the caller's list view.
    conversation.setUpdatedAt(now);
    conversations.save(conversation);
    return saved;
  }

  private Conversation authorize(UUID id, UUID actorId, UserRole actorRole) {
    Conversation conversation = conversations.findById(id)
        .orElseThrow(() -> new NotFoundException("Conversation not found"));
    if (actorRole != UserRole.ADMIN && !conversation.getClientId().equals(actorId)) {
      throw new AccessDeniedException("Access denied");
    }
    return conversation;
  }
}
