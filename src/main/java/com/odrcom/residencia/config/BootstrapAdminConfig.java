package com.odrcom.residencia.config;

import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.odrcom.residencia.core.service.BootstrapAdminService;

/**
 * Provisions the configured administrator at startup.
 *
 * <p>Staff sign in through Gov.br against a row that must already exist, so
 * without this there would be no way to create the first one.
 */
@Configuration
@EnableConfigurationProperties(BootstrapAdminProperties.class)
public class BootstrapAdminConfig {
  @Bean
  ApplicationRunner bootstrapAdministrator(BootstrapAdminProperties properties,
      BootstrapAdminService service) {
    return arguments -> {
      if (properties.isConfigured()) {
        service.provision(properties.getAdminCpf(), properties.getAdminName());
      }
    };
  }
}
