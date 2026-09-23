package com.odrcom.residencia.adapters.web.dto;

import java.util.Set;
import java.util.UUID;

import com.odrcom.residencia.adapters.security.AccountPrincipal;
import com.odrcom.residencia.adapters.security.ConsumerPrincipal;
import com.odrcom.residencia.adapters.security.EmployeePrincipal;
import com.odrcom.residencia.core.domain.AccessScope;
import com.odrcom.residencia.core.domain.Consumer;
import com.odrcom.residencia.core.domain.Permission;

/**
 * An authenticated caller, as returned over HTTP.
 *
 * <p>{@code permissions} is always present and is what clients branch on.
 * {@code role} is null for consumers, who hold no role, and a consumer's
 * {@code name} and {@code email} are null when they are anonymous.
 */
public record AccountResponse(
    UUID id,
    String name,
    String email,
    AccountKind kind,
    boolean anonymous,
    AccessScope scope,
    RoleSummary role,
    Set<Permission> permissions) {

  public static AccountResponse from(AccountPrincipal principal) {
    if (principal instanceof EmployeePrincipal employee) {
      return from(employee);
    }
    return from((ConsumerPrincipal) principal);
  }

  public static AccountResponse from(ConsumerPrincipal principal) {
    return new AccountResponse(principal.getId(), principal.getDisplayName(),
        principal.isAnonymous() ? null : principal.getUsername(),
        AccountKind.CONSUMER, principal.isAnonymous(), principal.getScope(), null,
        principal.getPermissions());
  }

  public static AccountResponse from(EmployeePrincipal principal) {
    RoleSummary role = new RoleSummary(principal.getRoleId(), principal.getRoleCode(),
        principal.getRoleName(), principal.getScope(), principal.getPermissions());
    return new AccountResponse(principal.getId(), principal.getDisplayName(), null,
        AccountKind.EMPLOYEE, false, principal.getScope(), role, principal.getPermissions());
  }

  public static AccountResponse from(Consumer consumer) {
    return new AccountResponse(consumer.getId(), consumer.getName(), consumer.getEmail(),
        AccountKind.CONSUMER, consumer.isAnonymous(), AccessScope.SELF, null,
        Consumer.PERMISSIONS);
  }
}
