package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import lombok.*;

/**
 * An internal division of the installation that tickets are routed to.
 *
 * <p>A sector is the unit {@link AccessScope#SECTOR} bounds: a gerente
 * supervises one, and staff belong to one through {@code Employee.sectorId}.
 *
 * <p>The earlier scaffolding carried an {@code Integer hierarchy} field with no
 * defined meaning. It is gone rather than preserved: what a hierarchy would
 * express here — escalation order, a reporting tree, filial membership — is an
 * open question, and a column nobody can interpret is not a head start on
 * answering it.
 *
 * <p>Sectors are disabled rather than deleted, because tickets and employees
 * reference them.
 */
@Getter
@Setter
@Table("sector")
public class Sector {
  @Id
  private UUID id;
  @Version
  private Long version;

  private String name;
  private String description;

  private boolean enabled;

  private Instant createdAt;
  private Instant updatedAt;

  /** Whether routing may send new tickets here. */
  public boolean acceptsRouting() {
    return enabled;
  }
}
