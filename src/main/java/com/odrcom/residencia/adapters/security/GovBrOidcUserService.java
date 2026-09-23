package com.odrcom.residencia.adapters.security;

import java.util.Map;

import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.stereotype.Service;

import com.odrcom.residencia.config.GovBrProperties;
import com.odrcom.residencia.core.domain.Employee;
import com.odrcom.residencia.core.domain.Role;
import com.odrcom.residencia.core.port.RoleRepository;
import com.odrcom.residencia.core.service.EmployeeAccessService;

/**
 * Maps a Gov.br login onto a provisioned employee.
 *
 * <p>Gov.br authenticates but authorizes nothing: any citizen can hold an
 * account there. A login therefore succeeds only when an employee row already
 * exists for the verified CPF, and the resulting authorities come from that
 * row's role. Nothing here creates an employee.
 *
 * <p>The CPF is read from the configured claim, falling back to {@code sub},
 * which Gov.br populates with the CPF. Email is never used to match, because it
 * is self-asserted and can change.
 */
@Service
public class GovBrOidcUserService extends OidcUserService {
  private final EmployeeAccessService employees;
  private final RoleRepository roles;
  private final GovBrProperties properties;

  public GovBrOidcUserService(EmployeeAccessService employees, RoleRepository roles,
      GovBrProperties properties) {
    this.employees = employees;
    this.roles = roles;
    this.properties = properties;
  }

  @Override
  public OidcUser loadUser(OidcUserRequest request) throws OAuth2AuthenticationException {
    OidcUser federated = super.loadUser(request);
    String subject = federated.getSubject();
    String cpf = claimCpf(federated.getClaims(), subject);

    Employee employee = employees.resolveGovLogin(cpf, subject)
        .orElseThrow(() -> denied("no_employee",
            "This Gov.br account is not provisioned as staff for this installation."));
    Role role = roles.findById(employee.getRoleId())
        .orElseThrow(() -> denied("missing_role",
            "The employee's role no longer exists."));

    return new EmployeeOidcUser(new EmployeePrincipal(employee, role),
        federated.getIdToken(), federated.getUserInfo());
  }

  private String claimCpf(Map<String, Object> claims, String subject) {
    Object claimed = claims.get(properties.getCpfClaim());
    String cpf = EmployeeAccessService.normalizeCpf(
        claimed == null ? null : claimed.toString());
    // Gov.br issues the CPF as the subject, so that is the fallback rather
    // than an email, which is self-asserted.
    return cpf != null ? cpf : EmployeeAccessService.normalizeCpf(subject);
  }

  private OAuth2AuthenticationException denied(String code, String description) {
    return new OAuth2AuthenticationException(new OAuth2Error(code, description, null), description);
  }
}
