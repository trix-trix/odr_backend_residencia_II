package com.odrcom.residencia.core.domain;

/**
 * What kind of chamado a {@link Ticket} is.
 *
 * <p>Both kinds share the aggregate: the diagram gives them the same intake,
 * routing and closure, and differs only in the screens that list them. Their
 * access rules are not settled, so nothing here grants one kind wider reach
 * than the other.
 */
public enum TicketType {
  /** Reclamação: a consumer's complaint against the installation. */
  RECLAMACAO,

  /** Denúncia: a report of misconduct. The diagram shows no submission path. */
  DENUNCIA
}
