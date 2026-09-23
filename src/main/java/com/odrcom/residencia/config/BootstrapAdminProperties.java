package com.odrcom.residencia.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * External configuration for the first administrator.
 *
 * <p>Kept out of migrations so no deployment ships with a predictable
 * administrator, and so the CPF can be supplied per installation.
 */
@ConfigurationProperties(prefix = "residencia.bootstrap")
public class BootstrapAdminProperties {
  /** CPF of the employee to provision as administrator; blank disables this. */
  private String adminCpf;
  /** Display name for that employee. */
  private String adminName;

  public String getAdminCpf() {
    return adminCpf;
  }

  public void setAdminCpf(String adminCpf) {
    this.adminCpf = adminCpf;
  }

  public String getAdminName() {
    return adminName;
  }

  public void setAdminName(String adminName) {
    this.adminName = adminName;
  }

  public boolean isConfigured() {
    return adminCpf != null && !adminCpf.isBlank();
  }
}
