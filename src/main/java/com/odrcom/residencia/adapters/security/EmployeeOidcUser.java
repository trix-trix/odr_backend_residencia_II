package com.odrcom.residencia.adapters.security;

import java.io.Serial;
import java.io.Serializable;
import java.util.Collection;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.OidcUserInfo;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;

import com.odrcom.residencia.core.domain.AccessScope;
import com.odrcom.residencia.core.domain.Actor;
import com.odrcom.residencia.core.domain.Permission;
import com.odrcom.residencia.core.domain.RoleCode;

/**
 * A staff member authenticated through Gov.br.
 *
 * <p>Wraps {@link EmployeePrincipal} so the rest of the application keeps
 * seeing an {@link AccountPrincipal}, while Spring Security's OIDC machinery
 * sees an {@link OidcUser}. Authorities come from the employee's role, never
 * from the provider: Gov.br says who someone is and nothing about what they
 * may do here.
 */
public final class EmployeeOidcUser implements OidcUser, AccountPrincipal, Serializable {
  @Serial
  private static final long serialVersionUID = 1L;

  private final EmployeePrincipal employee;
  private final OidcIdToken idToken;
  private final OidcUserInfo userInfo;

  public EmployeeOidcUser(EmployeePrincipal employee, OidcIdToken idToken, OidcUserInfo userInfo) {
    this.employee = employee;
    this.idToken = idToken;
    this.userInfo = userInfo;
  }

  /** The wrapped staff principal. */
  public EmployeePrincipal getEmployee() {
    return employee;
  }

  @Override
  public Map<String, Object> getClaims() {
    return idToken.getClaims();
  }

  @Override
  public OidcUserInfo getUserInfo() {
    return userInfo;
  }

  @Override
  public OidcIdToken getIdToken() {
    return idToken;
  }

  @Override
  public Map<String, Object> getAttributes() {
    return idToken.getClaims();
  }

  @Override
  public Collection<? extends GrantedAuthority> getAuthorities() {
    return employee.getAuthorities();
  }

  @Override
  public String getName() {
    return employee.getUsername();
  }

  @Override
  public UUID getId() {
    return employee.getId();
  }

  @Override
  public String getDisplayName() {
    return employee.getDisplayName();
  }

  @Override
  public AccessScope getScope() {
    return employee.getScope();
  }

  @Override
  public Set<Permission> getPermissions() {
    return employee.getPermissions();
  }

  @Override
  public Actor toActor() {
    return employee.toActor();
  }

  public UUID getRoleId() {
    return employee.getRoleId();
  }

  public RoleCode getRoleCode() {
    return employee.getRoleCode();
  }

  public String getRoleName() {
    return employee.getRoleName();
  }

  public UUID getSectorId() {
    return employee.getSectorId();
  }

  /** Always null: staff hold no password here. */
  @Override
  public String getPassword() {
    return null;
  }

  @Override
  public String getUsername() {
    return employee.getUsername();
  }

  @Override
  public boolean isEnabled() {
    return employee.isEnabled();
  }

  @Override
  public void eraseCredentials() {
    employee.eraseCredentials();
  }
}
