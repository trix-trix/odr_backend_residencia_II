package com.odrcom.residencia.core.port;

import java.util.List;
import java.util.UUID;

import org.springframework.data.repository.CrudRepository;

import com.odrcom.residencia.core.domain.Conversation;

public interface ConversationRepository extends CrudRepository<Conversation, UUID> {
  List<Conversation> findByClientIdOrderByUpdatedAtDesc(UUID clientId);
}
