package com.odrcom.residencia.adapters.security;

import java.io.Serial;
import java.io.Serializable;
import java.util.Collection;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;

import org.springframework.security.core.CredentialsContainer;
import org.springframework.security.core.GrantedAuthority;

import com.odrcom.residencia.core.domain.AccessScope;
import com.odrcom.residencia.core.domain.Actor;
import com.odrcom.residencia.core.domain.ActorKind;
import com.odrcom.residencia.core.domain.Employee;
import com.odrcom.residencia.core.domain.Permission;
import com.odrcom.residencia.core.domain.Role;
import com.odrcom.residencia.core.domain.RoleCode;

/**
 * An authenticated staff member.
 *
 * <p>Employees never hold a password, so {@link #getPassword()} is always null
 * and this principal must never reach a password-checking provider.
 */
public final class EmployeePrincipal implements AccountPrincipal, CredentialsContainer, Serializable {
  @Serial
  private static final long serialVersionUID = 1L;

  private final UUID id;
  private final String displayName;
  private final String cpf;
  private final UUID roleId;
  private final RoleCode roleCode;
  private final String roleName;
  private final AccessScope scope;
  private final UUID sectorId;
  private final Set<Permission> permissions;
  private final boolean enabled;
  private final Collection<GrantedAuthority> authorities;

  public EmployeePrincipal(Employee employee, Role role) {
    this.id = employee.getId();
    this.displayName = employee.getName();
    this.cpf = employee.getCpf();
    this.roleId = role.getId();
    this.roleCode = role.getCode();
    this.roleName = role.getName();
    this.scope = role.getScope();
    this.sectorId = employee.getSectorId();
    this.permissions = role.permissions();
    this.enabled = employee.isEnabled();
    this.authorities = AccountPrincipal.authorities(
        role.getCode() != null ? role.getCode().name() : null, this.permissions);
  }

  @Override
  public UUID getId() {
    return id;
  }

  @Override
  public String getDisplayName() {
    return displayName;
  }

  public String getCpf() {
    return cpf;
  }

  public UUID getRoleId() {
    return roleId;
  }

  /** The stable code of a seeded role; null for an installation-defined one. */
  public RoleCode getRoleCode() {
    return roleCode;
  }

  public String getRoleName() {
    return roleName;
  }

  /** The sector this employee works in. */
  public UUID getSectorId() {
    return sectorId;
  }

  @Override
  public AccessScope getScope() {
    return scope;
  }

  @Override
  public Set<Permission> getPermissions() {
    return permissions.isEmpty() ? EnumSet.noneOf(Permission.class) : EnumSet.copyOf(permissions);
  }

  @Override
  public Actor toActor() {
    return new Actor(ActorKind.EMPLOYEE, id, scope, permissions, sectorId);
  }

  @Override
  public Collection<? extends GrantedAuthority> getAuthorities() {
    return authorities;
  }

  /** Always null: staff authenticate through Gov.br and hold no password. */
  @Override
  public String getPassword() {
    return null;
  }

  @Override
  public String getUsername() {
    return cpf;
  }

  @Override
  public boolean isEnabled() {
    return enabled;
  }

  @Override
  public void eraseCredentials() {
    // Nothing to erase: this principal never carries a secret.
  }
}
