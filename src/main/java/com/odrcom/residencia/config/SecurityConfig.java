package com.odrcom.residencia.config;

import java.util.List;
import java.util.Map;

import org.springframework.context.annotation.Bean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.authentication.session.CompositeSessionAuthenticationStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.DelegatingSecurityContextRepository;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfAuthenticationStrategy;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;

import com.odrcom.residencia.adapters.security.ConsumerDetailsService;
import com.odrcom.residencia.adapters.security.GovBrOidcUserService;
import com.odrcom.residencia.adapters.security.AccountPrincipal;
import com.odrcom.residencia.adapters.security.JsonSecurityErrorHandler;
import com.odrcom.residencia.core.domain.Permission;

import jakarta.servlet.DispatcherType;

@Configuration
@EnableConfigurationProperties(GovBrProperties.class)
public class SecurityConfig {
  @Bean
  PasswordEncoder passwordEncoder() {
    String id = "pbkdf2@SpringSecurity_v5_8";
    return new DelegatingPasswordEncoder(id,
        Map.of(id, Pbkdf2PasswordEncoder.defaultsForSpringSecurity_v5_8()));
  }

  @Bean
  AuthenticationManager authenticationManager(ConsumerDetailsService detailsService,
      PasswordEncoder passwordEncoder) {
    DaoAuthenticationProvider provider = new DaoAuthenticationProvider(detailsService);
    provider.setPasswordEncoder(passwordEncoder);
    return new ProviderManager(provider);
  }

  @Bean
  SecurityContextRepository securityContextRepository() {
    return new DelegatingSecurityContextRepository(
        new RequestAttributeSecurityContextRepository(), new HttpSessionSecurityContextRepository());
  }

  @Bean
  CsrfTokenRepository csrfTokenRepository() {
    return new HttpSessionCsrfTokenRepository();
  }

  @Bean
  SessionAuthenticationStrategy sessionAuthenticationStrategy(CsrfTokenRepository csrfRepository) {
    return new CompositeSessionAuthenticationStrategy(List.of(
        new ChangeSessionIdAuthenticationStrategy(), new CsrfAuthenticationStrategy(csrfRepository)));
  }

  @Bean
  SecurityFilterChain apiFilterChain(HttpSecurity http, SecurityContextRepository contextRepository,
      CsrfTokenRepository csrfRepository, JsonSecurityErrorHandler errors,
      ObjectProvider<ClientRegistrationRepository> clientRegistrations,
      GovBrOidcUserService govBrUsers) throws Exception {
    // Staff login exists only once a Gov.br client is configured; without one
    // there is no registration repository and no login endpoint to expose.
    if (clientRegistrations.getIfAvailable() != null) {
      http.oauth2Login(oauth2 -> oauth2
          .userInfoEndpoint(userInfo -> userInfo.oidcUserService(govBrUsers)));
    }
    return http
        .csrf(csrf -> csrf.csrfTokenRepository(csrfRepository))
        .securityContext(context -> context.securityContextRepository(contextRepository))
        .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED))
        .requestCache(AbstractHttpConfigurer::disable)
        .formLogin(AbstractHttpConfigurer::disable)
        .httpBasic(AbstractHttpConfigurer::disable)
        .exceptionHandling(exceptions -> exceptions
            .authenticationEntryPoint(errors).accessDeniedHandler(errors))
        .authorizeHttpRequests(auth -> auth
            .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
            .requestMatchers(HttpMethod.GET, "/api/auth/csrf", "/api/auth/session",
                "/actuator/health", "/actuator/health/**").permitAll()
            // Anonymous consumers need to create an account and sign in with the
            // key it issues, both before any session identifies them.
            .requestMatchers(HttpMethod.POST, "/api/auth/register", "/api/auth/login",
                "/api/auth/anonymous", "/api/auth/key").permitAll()
            // Installation-defined roles have no compile-time name, so route rules
            // ask for the capability rather than the cargo.
            .requestMatchers("/api/admin/**")
            .hasAuthority(AccountPrincipal.PERMISSION_PREFIX + Permission.INSTALLATION_CONFIGURE.name())
            .anyRequest().authenticated())
        .logout(logout -> logout.logoutUrl("/api/auth/logout")
            .invalidateHttpSession(true).clearAuthentication(true).deleteCookies("SESSION")
            .logoutSuccessHandler((request, response, authentication) -> response.setStatus(204)))
        .build();
  }
}
