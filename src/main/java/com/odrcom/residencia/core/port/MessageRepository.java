package com.odrcom.residencia.core.port;

import java.util.List;
import java.util.UUID;

import org.springframework.data.repository.CrudRepository;

import com.odrcom.residencia.core.domain.Message;

public interface MessageRepository extends CrudRepository<Message, UUID> {
  List<Message> findByConversationIdOrderByCreatedAtAsc(UUID conversationId);
}
