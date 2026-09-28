package com.odrcom.residencia.core.domain;

import java.util.Set;

/**
 * What an installation accepts as an attachment.
 *
 * <p>The per-chamado totals count every file on the chamado, whether it was
 * filed at intake or sent in a message on any of its conversations: a limit a
 * consumer could sidestep by replying instead of attaching would not limit
 * anything.
 *
 * @param maxFileBytes the largest single file
 * @param maxFilesPerTicket how many files one chamado may hold in all
 * @param maxBytesPerTicket how many bytes one chamado may hold in all
 * @param allowedTypes which recognised types are accepted
 */
public record AttachmentLimits(long maxFileBytes, int maxFilesPerTicket, long maxBytesPerTicket,
    Set<AttachmentMediaType> allowedTypes) {

  public AttachmentLimits {
    if (maxFileBytes <= 0 || maxFilesPerTicket <= 0 || maxBytesPerTicket <= 0) {
      throw new IllegalArgumentException("Attachment limits must be positive");
    }
    if (maxFileBytes > maxBytesPerTicket) {
      throw new IllegalArgumentException(
          "A single file may not be allowed to exceed the per-chamado total");
    }
    if (allowedTypes.isEmpty()) {
      throw new IllegalArgumentException("At least one attachment type must be allowed");
    }
    allowedTypes = Set.copyOf(allowedTypes);
  }

  public boolean allows(AttachmentMediaType type) {
    return allowedTypes.contains(type);
  }
}
