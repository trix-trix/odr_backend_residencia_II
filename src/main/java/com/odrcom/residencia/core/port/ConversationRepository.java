package com.odrcom.residencia.core.port;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.repository.CrudRepository;

import com.odrcom.residencia.core.domain.Conversation;
import com.odrcom.residencia.core.domain.ConversationType;

public interface ConversationRepository extends CrudRepository<Conversation, UUID> {
  /** A ticket holds at most one thread of each type. */
  Optional<Conversation> findByTicketIdAndType(UUID ticketId, ConversationType type);

  List<Conversation> findByTicketId(UUID ticketId);
}
