package com.odrcom.residencia.adapters.security;

import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

import com.odrcom.residencia.core.port.UserRepository;
import com.odrcom.residencia.core.service.AccountService;

@Service
public class AccountDetailsService implements UserDetailsService {
  private final UserRepository repository;

  public AccountDetailsService(UserRepository repository) {
    this.repository = repository;
  }

  @Override
  public UserDetails loadUserByUsername(String email) {
    return repository.findByEmail(AccountService.normalizeEmail(email))
        .map(AccountPrincipal::new)
        .orElseThrow(() -> new UsernameNotFoundException("Invalid email or password"));
  }
}
