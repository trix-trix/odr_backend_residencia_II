package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import lombok.*;

/**
 * A cargo an installation grants to its accounts.
 *
 * <p>Roles are rows rather than enum constants so an installation can define
 * cargos its own structure needs. Four are seeded and carry a {@link RoleCode};
 * anything an administrator creates has none.
 *
 * <p>The capabilities are a {@link Permission} bitmask, so granting or revoking
 * one is an update to this row rather than a migration.
 */
@Getter
@Setter
@Table("role")
public class Role {
  @Id
  private UUID id;
  @Version
  private Long version;
  /** Stable key of a seeded role; null for installation-defined roles. */
  private RoleCode code;
  /** Administrator-editable label. Never use it as a lookup key. */
  private String name;
  private String description;
  /** Capabilities as a {@link Permission} bitmask. */
  private long permissionMask;
  private AccessScope scope;
  /** Seeded roles cannot be deleted, so an installation cannot lock itself out. */
  private boolean systemRole;
  private Instant createdAt;
  private Instant updatedAt;

  public Set<Permission> permissions() {
    return Permissions.fromMask(permissionMask);
  }

  public boolean hasPermission(Permission permission) {
    return Permissions.contains(permissionMask, permission);
  }

  public void setPermissions(Set<Permission> permissions) {
    this.permissionMask = Permissions.toMask(permissions);
  }

  public void grant(Permission permission) {
    this.permissionMask |= permission.flag();
  }

  public void revoke(Permission permission) {
    this.permissionMask &= ~permission.flag();
  }

  /** Whether this role is staff rather than an external consumer. */
  public boolean isStaff() {
    return scope != AccessScope.SELF;
  }

  /** Whether an installation defined this role rather than the seed. */
  public boolean isCustom() {
    return code == null;
  }

  /** Whether this role still matches the permissions it was seeded with. */
  public boolean matchesSeededDefaults() {
    return code != null && permissionMask == code.defaultMask();
  }
}
