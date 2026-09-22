package com.odrcom.residencia.adapters.web.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ConversationCreateRequest(
    @NotBlank @Size(max = 160) String subject) {
  public ConversationCreateRequest {
    subject = subject == null ? null : subject.strip();
  }
}
