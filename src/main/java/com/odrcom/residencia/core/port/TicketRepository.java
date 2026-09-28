package com.odrcom.residencia.core.port;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jdbc.repository.query.Query;
import org.springframework.data.repository.CrudRepository;
import org.springframework.data.repository.query.Param;

import com.odrcom.residencia.core.domain.Ticket;
import com.odrcom.residencia.core.domain.TicketStatus;

public interface TicketRepository extends CrudRepository<Ticket, UUID> {
  /**
   * Anonymous lookup by código de acompanhamento. The code is an identifier,
   * not a credential, so finding a ticket here is not authorisation to read it.
   */
  Optional<Ticket> findByTrackingCode(String trackingCode);

  /** "Minhas reclamações": what one consumer filed. */
  List<Ticket> findByConsumerIdOrderByCreatedAtDesc(UUID consumerId);

  /** "Meus atendimentos": what one staff member is working. */
  List<Ticket> findByAssigneeIdOrderByCreatedAtDesc(UUID assigneeId);

  /** A sector's queue, for a gerente supervising it. */
  List<Ticket> findBySectorIdAndStatusOrderByCreatedAtDesc(UUID sectorId, TicketStatus status);

  boolean existsByTrackingCode(String trackingCode);

  /**
   * Reads a ticket and holds its row lock until the surrounding transaction
   * ends, so checks against everything filed on it cannot race each other.
   */
  @Query("SELECT * FROM ticket WHERE id = :id FOR UPDATE")
  Optional<Ticket> findByIdForUpdate(@Param("id") UUID id);
}
