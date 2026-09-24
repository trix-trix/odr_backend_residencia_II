package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import lombok.*;

/**
 * A chamado: the case a consumer opens and the installation works to closure.
 *
 * <p>The diagram calls this object by three names — reclamação or denúncia when
 * it is filed, caso once it is being worked — but never opens one from another,
 * so they are one aggregate and {@link TicketType} carries the distinction.
 *
 * <p>An atendimento is not a separate row. The staff member working a chamado
 * is recorded here as {@code assigneeId}, and every routing, reply and status
 * change is appended to {@link TicketEvent}. "Meus atendimentos" is therefore a
 * query over assignment, and "Visualizar andamento" a read of the events.
 *
 * <p>Attachments and conversations reference this ticket rather than nesting
 * inside it. Spring Data JDBC loads an aggregate whole, so a nested collection
 * would drag every message and every file record into memory to read a status.
 */
@Getter
@Setter
@Table("ticket")
public class Ticket {
  @Id
  private UUID id;
  @Version
  private Long version;

  private TicketType type;

  /** Chosen by the consumer at intake; drives the sector and priority defaults. */
  private UUID categoryId;

  /** "Informar problema": the short statement of what went wrong. */
  private String problem;

  /** "Adicionar detalhes": the long-form account. */
  private String details;

  private TicketStatus status;

  /**
   * Graded from the category's default at intake. Nothing enforces who may
   * change it: the diagram proposes prioritisation on a sticky note only.
   */
  private TicketPriority priority;

  /**
   * The account that filed it, anonymous or identified. Never null: an
   * anonymous consumer still holds a row, so a ticket always has an owner.
   */
  private UUID consumerId;

  /** The código de acompanhamento. An identifier, not a credential. */
  private String trackingCode;

  /** Set by routing; null until the ticket leaves triage. */
  private UUID sectorId;

  /** The employee working it. Null while unassigned. */
  private UUID assigneeId;

  /** The route taken at "Como será resolvido?". Null until that branch. */
  private ResolutionPath resolutionPath;

  /** The recorded outcome, including a formalised mediation result. */
  private String resolution;

  private Instant createdAt;
  private Instant updatedAt;
  private Instant resolvedAt;
  private Instant closedAt;

  /** Whether a sector has taken it on. */
  public boolean isRouted() {
    return sectorId != null;
  }

  /** Whether a staff member is working it. */
  public boolean isAssigned() {
    return assigneeId != null;
  }

  /** Whether it still needs work. */
  public boolean isOpen() {
    return status != TicketStatus.CLOSED;
  }

  /** Whether it reached mediation, whatever the mediation then decided. */
  public boolean isMediated() {
    return resolutionPath == ResolutionPath.MEDIATION;
  }
}
