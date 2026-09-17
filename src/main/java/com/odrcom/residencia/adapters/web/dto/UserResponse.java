package com.odrcom.residencia.adapters.web.dto;

import java.util.UUID;

import com.odrcom.residencia.adapters.security.AccountPrincipal;
import com.odrcom.residencia.core.domain.User;
import com.odrcom.residencia.core.domain.UserRole;

public record UserResponse(UUID id, String name, String email, UserRole role) {
  public static UserResponse from(User user) {
    return new UserResponse(user.getId(), user.getName(), user.getEmail(), user.getRole());
  }

  public static UserResponse from(AccountPrincipal principal) {
    return new UserResponse(principal.getId(), principal.getDisplayName(),
        principal.getUsername(), principal.getRole());
  }
}
