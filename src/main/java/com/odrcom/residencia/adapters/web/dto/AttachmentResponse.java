package com.odrcom.residencia.adapters.web.dto;

import java.time.Instant;
import java.util.UUID;

import com.odrcom.residencia.core.domain.ActorKind;
import com.odrcom.residencia.core.domain.Attachment;

/**
 * An attachment's metadata. Exactly one of {@code ticketId} and
 * {@code messageId} is set. The storage key is never exposed: it is an
 * internal address, and the bytes are served only through the download route.
 */
public record AttachmentResponse(
    UUID id,
    UUID ticketId,
    UUID messageId,
    String filename,
    String contentType,
    long sizeBytes,
    String sha256,
    ActorKind uploadedByKind,
    Instant uploadedAt) {

  public static AttachmentResponse from(Attachment attachment) {
    return new AttachmentResponse(attachment.getId(), attachment.getTicketId(),
        attachment.getMessageId(), attachment.getFilename(), attachment.getContentType(),
        attachment.getSizeBytes(), attachment.getSha256(), attachment.getUploadedByKind(),
        attachment.getUploadedAt());
  }
}
