package com.odrcom.residencia.core.domain;

import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/**
 * The stable key of a seeded {@link Role}.
 *
 * <p>Roles live in a table so an installation can define its own cargos, but
 * three are seeded because code must be able to find them, and provisioning the
 * first administrator needs {@link #ADMIN}. The code is immutable while {@code
 * Role.name} is editable, so renaming "Mediador" to "Ouvidor" does not break a
 * lookup. Custom roles carry no code.
 *
 * <p>Roles describe staff only. Consumers are a separate aggregate whose
 * capabilities are fixed in code, so no role edit can reach them.
 *
 * <p>The permissions here are the seeded defaults only. Once an installation
 * edits a role, the row is authoritative and these values no longer describe
 * it; they remain the definition of "factory settings".
 */
public enum RoleCode {
  /** The common staff member, who works and mediates cases in their sector. */
  MEDIATOR(AccessScope.SECTOR, Defaults.MEDIATOR),

  /** Supervises one sector: mediator case work plus staff access control in it. */
  MANAGER(AccessScope.SECTOR, Defaults.MANAGER),

  /** Installation-wide administration, including branding and configuration. */
  ADMIN(AccessScope.INSTALLATION, Defaults.ADMIN);

  private final AccessScope scope;
  private final Set<Permission> defaultPermissions;

  RoleCode(AccessScope scope, Set<Permission> defaultPermissions) {
    this.scope = scope;
    this.defaultPermissions = Set.copyOf(defaultPermissions);
  }

  /** The scope the seeded role is created with. */
  public AccessScope scope() {
    return scope;
  }

  /** The permissions the seeded role is created with. */
  public Set<Permission> defaultPermissions() {
    return defaultPermissions;
  }

  /** The seeded permissions as the mask stored in {@code role.permission_mask}. */
  public long defaultMask() {
    return Permissions.toMask(defaultPermissions);
  }

  /**
   * Permission sets held outside the enum because Java forbids an enum
   * constructor argument from referencing the enum's own constants, which
   * MANAGER needs in order to build on MEDIATOR.
   */
  private static final class Defaults {
    private static final Set<Permission> MEDIATOR = EnumSet.of(
        Permission.TICKET_VIEW_ASSIGNED,
        Permission.TICKET_RESPOND,
        Permission.TICKET_PRIORITIZE,
        Permission.TICKET_CLOSE,
        Permission.MEDIATION_CONDUCT,
        Permission.MEDIATION_FORMALIZE);

    // Sector-scoped: TICKET_VIEW_ALL and the staff permissions reach only the
    // manager's own sector until a service widens the scope.
    private static final Set<Permission> MANAGER = plus(MEDIATOR,
        Permission.TICKET_VIEW_ALL,
        Permission.TICKET_ASSIGN,
        Permission.STAFF_VIEW,
        Permission.STAFF_MANAGE,
        Permission.STAFF_PERMISSIONS,
        Permission.REPORT_VIEW,
        Permission.REPORT_EXPORT);

    private static final Set<Permission> ADMIN = EnumSet.allOf(Permission.class);

    private static Set<Permission> plus(Set<Permission> base, Permission... extra) {
      EnumSet<Permission> merged = EnumSet.copyOf(base);
      merged.addAll(List.of(extra));
      return merged;
    }

    private Defaults() {
    }
  }
}
