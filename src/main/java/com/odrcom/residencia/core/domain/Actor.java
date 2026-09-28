package com.odrcom.residencia.core.domain;

import java.util.Set;
import java.util.UUID;

/**
 * Who is asking a service to act, reduced to what authorization decisions read.
 *
 * <p>Services take this rather than a security principal, so the core does not
 * depend on how anyone signed in. The web adapter builds it from the session.
 *
 * @param kind whether the caller is a consumer or an employee
 * @param id the caller's row in the table {@code kind} names
 * @param scope the breadth of records the caller's permissions reach
 * @param permissions what the caller may do
 * @param sectorId the employee's sector; always null for a consumer
 */
public record Actor(ActorKind kind, UUID id, AccessScope scope, Set<Permission> permissions,
    UUID sectorId) {

  public Actor {
    permissions = Set.copyOf(permissions);
  }

  public boolean isConsumer() {
    return kind == ActorKind.CONSUMER;
  }

  public boolean isEmployee() {
    return kind == ActorKind.EMPLOYEE;
  }

  public boolean can(Permission permission) {
    return permissions.contains(permission);
  }

  /** Whether this actor is the one a kind-plus-id reference names. */
  public boolean is(ActorKind otherKind, UUID otherId) {
    return kind == otherKind && id.equals(otherId);
  }
}
