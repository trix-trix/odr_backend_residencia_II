package com.odrcom.residencia.core.port;

import java.util.List;
import java.util.UUID;

import org.springframework.data.repository.CrudRepository;

import com.odrcom.residencia.core.domain.TicketEvent;

public interface TicketEventRepository extends CrudRepository<TicketEvent, UUID> {
  /** The andamento, oldest first, as a reader follows it. */
  List<TicketEvent> findByTicketIdOrderByOccurredAtAsc(UUID ticketId);
}
