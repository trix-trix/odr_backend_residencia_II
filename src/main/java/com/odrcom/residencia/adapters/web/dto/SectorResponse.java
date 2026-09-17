package com.odrcom.residencia.adapters.web.dto;

import java.time.Instant;
import java.util.UUID;

public record SectorResponse(
    UUID id,
    String name,
    Integer hierarchy,
    Instant createdAt,
    Instant updatedAt) {
}
