package com.odrcom.residencia.core.port;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jdbc.repository.query.Query;
import org.springframework.data.repository.CrudRepository;
import org.springframework.data.repository.query.Param;

import com.odrcom.residencia.core.domain.Attachment;

public interface AttachmentRepository extends CrudRepository<Attachment, UUID> {
  /** Media filed with the chamado itself, at "Anexar mídia". */
  List<Attachment> findByTicketIdOrderByUploadedAtAsc(UUID ticketId);

  /** Files sent with one message. */
  List<Attachment> findByMessageIdOrderByUploadedAtAsc(UUID messageId);

  /** Every file on a chamado: filed with it, or sent in any of its conversations. */
  @Query("""
      SELECT COUNT(*) FROM attachment
      WHERE ticket_id = :ticketId
         OR message_id IN (SELECT m.id FROM message m
                           JOIN conversation c ON c.id = m.conversation_id
                           WHERE c.ticket_id = :ticketId)
      """)
  long countOnTicket(@Param("ticketId") UUID ticketId);

  /** The bytes of every file {@link #countOnTicket} counts. */
  @Query("""
      SELECT COALESCE(SUM(size_bytes), 0) FROM attachment
      WHERE ticket_id = :ticketId
         OR message_id IN (SELECT m.id FROM message m
                           JOIN conversation c ON c.id = m.conversation_id
                           WHERE c.ticket_id = :ticketId)
      """)
  long totalBytesOnTicket(@Param("ticketId") UUID ticketId);
}
