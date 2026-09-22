package com.odrcom.residencia.adapters.web.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record MessageCreateRequest(
    @NotBlank @Size(max = 4000) String content) {
  public MessageCreateRequest {
    content = content == null ? null : content.strip();
  }
}
