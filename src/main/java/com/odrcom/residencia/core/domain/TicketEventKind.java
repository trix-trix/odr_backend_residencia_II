package com.odrcom.residencia.core.domain;

/**
 * What happened to a {@link Ticket}, as one entry in its andamento.
 *
 * <p>These name events the six flows draw. Mediation appears here rather than
 * as its own aggregate: the staff member who works a chamado is the mediator,
 * so mediation is a phase of the same ticket, and its accept, refuse, agree and
 * formalise steps are recorded as they happen. If mediation later needs state
 * a ticket cannot hold — its own participants, or a lifecycle that outlives the
 * assignment — it earns a table then, on the evidence.
 */
public enum TicketEventKind {
  /** Filed by a consumer. */
  SUBMITTED,

  /** Sent to a sector. "Encaminhar para setor responsável". */
  ROUTED,

  /** Given to, or taken by, a staff member. */
  ASSIGNED,

  /** Graded, whether at intake from the category or by hand afterwards. */
  PRIORITISED,

  /** Either side answered. "Responder consumidor" / "Enviar resposta". */
  REPLIED,

  /** The status moved. */
  STATUS_CHANGED,

  /** The resolution route was chosen at "Como será resolvido?". */
  RESOLUTION_PATH_CHOSEN,

  /** A mediator took the case on. "Aceitar mediação: sim". */
  MEDIATION_ACCEPTED,

  /**
   * A mediator declined it. "Registrar recusa" — distinct from a mediation
   * that ran and reached no agreement.
   */
  MEDIATION_REFUSED,

  /** The parties agreed. "Registrar acordo". */
  AGREEMENT_RECORDED,

  /** The mediation ended without agreement. "Registrar ausência de acordo". */
  NO_AGREEMENT_RECORDED,

  /** The agreed result was written up. "Formalizar resultado". */
  RESULT_FORMALISED,

  /** An outcome was recorded for the ticket itself. */
  RESOLVED,

  /** Finished. "Caso encerrado". */
  CLOSED
}
