package com.odrcom.residencia.core.domain;

/**
 * Which aggregate an actor comes from.
 *
 * <p>Consumers and employees are separate tables with separate identifier
 * spaces, so anything recording "who did this" needs the kind alongside the
 * id. A single foreign key cannot point at both.
 */
public enum ActorKind {
  CONSUMER,
  EMPLOYEE,

  /** The application itself: routing defaults, timers, provisioning. */
  SYSTEM
}
