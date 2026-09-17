package com.odrcom.residencia.adapters.web.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

public record SectorUpdateRequest(
    @NotBlank @Size(max = 120) String name,
    @NotNull @PositiveOrZero Integer hierarchy) {
}
