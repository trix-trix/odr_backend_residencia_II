package com.odrcom.residencia.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Gov.br specifics that are not part of the standard OAuth2 client settings.
 *
 * <p>The provider itself is configured under {@code
 * spring.security.oauth2.client.*} with the registration id {@code govbr};
 * staff login stays inactive until that exists.
 */
@ConfigurationProperties(prefix = "residencia.auth.gov")
public class GovBrProperties {
  /** Claim carrying the CPF. Gov.br also issues it as the subject. */
  private String cpfClaim = "cpf";

  public String getCpfClaim() {
    return cpfClaim;
  }

  public void setCpfClaim(String cpfClaim) {
    this.cpfClaim = cpfClaim;
  }
}
