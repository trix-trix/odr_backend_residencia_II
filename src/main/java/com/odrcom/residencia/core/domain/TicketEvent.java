package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import lombok.*;

/**
 * One entry in a {@link Ticket}'s andamento.
 *
 * <p>Append-only: an event says what happened and is never edited, so the
 * history a consumer reads at "Status/andamento" and an administrator at
 * "Visualizar andamento" is the same record the installation acted on.
 *
 * <p>It carries a version even so. Identifiers are assigned by the application,
 * so Spring Data JDBC has nothing else to tell a new row from an existing one
 * and would issue an UPDATE that matches nothing. The column is how an insert
 * happens at all here, not an invitation to edit history.
 *
 * <p>It is its own aggregate rather than a collection on the ticket. Spring
 * Data JDBC would otherwise load every event to read a ticket, and rewrite the
 * whole history on each save.
 *
 * <p>The actor is a kind plus an id because consumers and employees are
 * separate tables; {@link ActorKind#SYSTEM} covers what the application did on
 * nobody's behalf, and then {@code actorId} is null.
 */
@Getter
@Setter
@Table("ticket_event")
public class TicketEvent {
  @Id
  private UUID id;
  /** Present so an insert is recognised as one; rows are never updated. */
  @Version
  private Long version;

  private UUID ticketId;

  private TicketEventKind kind;

  private ActorKind actorKind;

  /** Null for {@link ActorKind#SYSTEM}. */
  private UUID actorId;

  /** What a reader needs to make sense of the entry; never a second source of truth. */
  private String note;

  private Instant occurredAt;

  /** Whether the installation itself recorded this, rather than a person. */
  public boolean isSystemGenerated() {
    return actorKind == ActorKind.SYSTEM;
  }
}
