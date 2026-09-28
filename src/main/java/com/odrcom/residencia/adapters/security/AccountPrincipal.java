package com.odrcom.residencia.adapters.security;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.springframework.security.core.CredentialsContainer;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import com.odrcom.residencia.core.domain.AccessScope;
import com.odrcom.residencia.core.domain.Actor;
import com.odrcom.residencia.core.domain.Permission;

/**
 * What an authenticated caller is, regardless of how they signed in.
 *
 * <p>Consumers and employees authenticate through entirely different
 * mechanisms, so they are separate implementations rather than one row with a
 * kind column.
 */
public interface AccountPrincipal extends UserDetails, CredentialsContainer {
  /** Authority prefix for permissions, distinct from Spring's ROLE_ prefix. */
  String PERMISSION_PREFIX = "PERM_";

  UUID getId();

  String getDisplayName();

  /** The breadth of records this caller may act on. */
  AccessScope getScope();

  Set<Permission> getPermissions();

  default boolean hasPermission(Permission permission) {
    return getPermissions().contains(permission);
  }

  /** This caller as services see it, free of how they signed in. */
  Actor toActor();

  /**
   * Grants each permission as a PERM_ authority so rules ask for a capability,
   * plus an optional ROLE_ authority. Installation-defined roles have no
   * compile-time name, so no rule may depend on the ROLE_ form.
   */
  static Collection<GrantedAuthority> authorities(String roleName, Set<Permission> permissions) {
    Collection<GrantedAuthority> authorities = new ArrayList<>(permissions.size() + 1);
    if (roleName != null) {
      authorities.add(new SimpleGrantedAuthority("ROLE_" + roleName));
    }
    for (Permission permission : permissions) {
      authorities.add(new SimpleGrantedAuthority(PERMISSION_PREFIX + permission.name()));
    }
    return List.copyOf(authorities);
  }
}
