package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.UUID;
import lombok.*;

@Getter
@Setter
public class Sector {
  private UUID id;
  private String name;
  private Integer hierarchy;
  private Instant createdAt;
  private Instant updatedAt;
}
