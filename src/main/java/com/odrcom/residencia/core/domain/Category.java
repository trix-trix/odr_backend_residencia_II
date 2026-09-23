package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import lombok.*;

/**
 * A kind of problem a consumer can file a {@link Ticket} under.
 *
 * <p>Categories are rows an administrator maintains ("Categorias de
 * reclamação"), not an enum, so an installation can describe the problems it
 * actually receives without a release.
 *
 * <p>The category is what lets a chamado be graded and routed the moment it
 * arrives: {@code defaultSectorId} names the sector that normally handles this
 * kind of problem and {@code defaultPriority} how urgently it is usually
 * treated. Both are <strong>defaults for staff to apply</strong>, not rules
 * that fire by themselves — whether intake routes automatically or a human
 * confirms is a service decision nothing here makes. Both are nullable, so a
 * category with no usual home simply offers no suggestion.
 *
 * <p>A category is disabled rather than deleted, because tickets reference it
 * and a closed case must stay explicable.
 */
@Getter
@Setter
@Table("category")
public class Category {
  @Id
  private UUID id;
  @Version
  private Long version;

  private String name;
  private String description;

  /** The sector that normally handles this kind of problem. */
  private UUID defaultSectorId;

  /** How urgently this kind of problem is normally treated. */
  private TicketPriority defaultPriority;

  /** Disabled categories stay readable but cannot be chosen at intake. */
  private boolean enabled;

  private Instant createdAt;
  private Instant updatedAt;

  /** Whether intake may offer this category. */
  public boolean isSelectable() {
    return enabled;
  }

  /** Whether the category can suggest where a ticket should go. */
  public boolean suggestsRouting() {
    return defaultSectorId != null;
  }
}
