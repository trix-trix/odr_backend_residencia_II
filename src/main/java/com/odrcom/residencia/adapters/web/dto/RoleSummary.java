package com.odrcom.residencia.adapters.web.dto;

import java.util.Set;
import java.util.UUID;

import com.odrcom.residencia.core.domain.AccessScope;
import com.odrcom.residencia.core.domain.Permission;
import com.odrcom.residencia.core.domain.Role;
import com.odrcom.residencia.core.domain.RoleCode;

/**
 * The cargo an account holds, as returned over HTTP.
 *
 * <p>Permissions are listed by name rather than as the stored mask, so a client
 * never depends on bit positions. {@code code} is null for a role the
 * installation defined, so clients must branch on permissions, not on the code.
 */
public record RoleSummary(
    UUID id,
    RoleCode code,
    String name,
    AccessScope scope,
    Set<Permission> permissions) {

  public static RoleSummary from(Role role) {
    return new RoleSummary(role.getId(), role.getCode(), role.getName(), role.getScope(),
        role.permissions());
  }
}
