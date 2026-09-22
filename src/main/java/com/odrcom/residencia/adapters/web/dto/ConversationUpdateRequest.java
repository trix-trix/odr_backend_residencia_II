package com.odrcom.residencia.adapters.web.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ConversationUpdateRequest(
    @NotBlank @Size(max = 160) String subject) {
  public ConversationUpdateRequest {
    subject = subject == null ? null : subject.strip();
  }
}
