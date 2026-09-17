package com.odrcom.residencia.adapters.security;

import java.io.Serial;
import java.util.List;
import java.util.UUID;

import org.springframework.security.core.authority.SimpleGrantedAuthority;

import com.odrcom.residencia.core.domain.User;
import com.odrcom.residencia.core.domain.UserRole;

public final class AccountPrincipal extends org.springframework.security.core.userdetails.User {
  @Serial
  private static final long serialVersionUID = 1L;

  private final UUID id;
  private final String displayName;
  private final UserRole role;

  public AccountPrincipal(User user) {
    super(user.getEmail(), user.getPasswordHash(), user.isEnabled(), true, true, true,
        List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name())));
    this.id = user.getId();
    this.displayName = user.getName();
    this.role = user.getRole();
  }

  public UUID getId() {
    return id;
  }

  public String getDisplayName() {
    return displayName;
  }

  public UserRole getRole() {
    return role;
  }
}
