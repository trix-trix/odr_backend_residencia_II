package com.odrcom.residencia.core.domain;

/**
 * The route chosen at the diagram's "Como será resolvido?" branch.
 *
 * <p>{@link #OTHER} is the diagram's "outra solução", which it names without
 * describing. It is kept as a recorded choice rather than being guessed at, so
 * a ticket that took neither of the other two routes is still explicable.
 */
public enum ResolutionPath {
  /** Settled directly between consumer and staff. */
  NEGOTIATION,

  /** Referred to a mediator. */
  MEDIATION,

  /** "Outra solução": recorded, deliberately undefined. */
  OTHER
}
