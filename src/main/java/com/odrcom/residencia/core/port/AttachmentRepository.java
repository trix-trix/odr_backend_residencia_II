package com.odrcom.residencia.core.port;

import java.util.List;
import java.util.UUID;

import org.springframework.data.repository.CrudRepository;

import com.odrcom.residencia.core.domain.Attachment;

public interface AttachmentRepository extends CrudRepository<Attachment, UUID> {
  /** Media filed with the chamado itself, at "Anexar mídia". */
  List<Attachment> findByTicketIdOrderByUploadedAtAsc(UUID ticketId);

  /** Files sent with one message. */
  List<Attachment> findByMessageIdOrderByUploadedAtAsc(UUID messageId);
}
