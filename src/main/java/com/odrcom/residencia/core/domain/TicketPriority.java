package com.odrcom.residencia.core.domain;

/**
 * How urgently a {@link Ticket} should be worked.
 *
 * <p>A {@link Category} carries a default priority, so a ticket can be graded
 * the moment it is filed. What may override that default, and whether staff
 * may raise it by hand, is a service rule that does not exist yet:
 * {@code TICKET_PRIORITIZE} names the capability but nothing enforces it.
 */
public enum TicketPriority {
  LOW,
  MEDIUM,
  HIGH
}
