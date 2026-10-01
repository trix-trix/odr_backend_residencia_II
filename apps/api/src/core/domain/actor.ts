import type { AccessScope, ActorKind, Permission } from '@residencia/contracts';

/**
 * Who is asking a service to act, reduced to what authorization decisions read.
 *
 * Services take this rather than a session principal, so the core does not
 * depend on how anyone signed in. The HTTP adapter builds it from the session.
 */
export interface Actor {
  readonly kind: ActorKind;
  /** The caller's row in the table `kind` names. */
  readonly id: string;
  /** The breadth of records the caller's permissions reach. */
  readonly scope: AccessScope;
  readonly permissions: ReadonlySet<Permission>;
  /** The employee's sector; always null for a consumer. */
  readonly sectorId: string | null;
}

export function can(actor: Actor, permission: Permission): boolean {
  return actor.permissions.has(permission);
}

/** Whether this actor is the one a kind-plus-id reference names. */
export function isActor(actor: Actor, kind: ActorKind, id: string | null): boolean {
  return actor.kind === kind && actor.id === id;
}
