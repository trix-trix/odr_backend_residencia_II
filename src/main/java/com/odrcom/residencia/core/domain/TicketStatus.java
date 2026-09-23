package com.odrcom.residencia.core.domain;

/**
 * Where a {@link Ticket} stands, as the six user flows draw it.
 *
 * <p>These are the states the diagram names, not a validated state machine.
 * Which transitions are legal — whether a resolved ticket may reopen, whether
 * closure requires an answered survey — is an open product decision, so no
 * guard is implemented and any value may currently follow any other. Add the
 * transition table with the service that owns it, not here.
 */
public enum TicketStatus {
  /** Filed by a consumer and awaiting triage. "Reclamação registrada". */
  SUBMITTED,

  /** Routed to the responsible sector. "Encaminhamento para setor". */
  ROUTED,

  /** Being worked by its assignee. "Atendimento". */
  IN_SERVICE,

  /** Being settled directly with the consumer. "Negociação". */
  IN_NEGOTIATION,

  /** Referred to mediation and awaiting or under it. "Mediação". */
  IN_MEDIATION,

  /** An outcome is recorded; the survey may still be outstanding. */
  RESOLVED,

  /** Finished. "Caso encerrado". */
  CLOSED
}
