package com.odrcom.residencia.adapters.security;

import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

import com.odrcom.residencia.core.domain.Consumer;
import com.odrcom.residencia.core.port.ConsumerRepository;
import com.odrcom.residencia.core.service.ConsumerAccountService;

/**
 * Loads identified consumers for password authentication.
 *
 * <p>Only consumers reach this service. Employees authenticate through Gov.br
 * and hold no password, so no lookup here can ever return one.
 */
@Service
public class ConsumerDetailsService implements UserDetailsService {
  private final ConsumerRepository consumers;

  public ConsumerDetailsService(ConsumerRepository consumers) {
    this.consumers = consumers;
  }

  @Override
  public UserDetails loadUserByUsername(String email) {
    Consumer consumer = consumers.findByEmail(ConsumerAccountService.normalizeEmail(email))
        .filter(Consumer::hasPasswordCredential)
        .orElseThrow(() -> new UsernameNotFoundException("Invalid email or password"));
    return new ConsumerPrincipal(consumer);
  }
}
