package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import lombok.*;

@Getter
@Setter
@Table("app_user")
public class User {
  @Id
  private UUID id;
  @Version
  private Long version;
  private String name;
  private String email;
  private String passwordHash;
  private UserRole role;
  private boolean enabled;
  private Instant createdAt;
  private Instant updatedAt;
}
