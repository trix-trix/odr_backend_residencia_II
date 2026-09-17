package com.odrcom.residencia.adapters.web.dto;

import java.util.Map;

public record ApiError(
    String message,
    Map<String, String> fieldErrors) {

  public ApiError(String message) {
    this(message, Map.of());
  }
}
