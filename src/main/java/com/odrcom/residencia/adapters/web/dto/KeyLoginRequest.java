package com.odrcom.residencia.adapters.web.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Signs an anonymous consumer in with the key they were issued. */
public record KeyLoginRequest(@NotBlank @Size(max = 128) String key) {
}
