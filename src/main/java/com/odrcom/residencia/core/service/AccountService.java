package com.odrcom.residencia.core.service;

import java.time.Instant;
import java.util.Locale;
import java.util.UUID;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.relational.core.conversion.DbActionExecutionException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import com.odrcom.residencia.core.domain.User;
import com.odrcom.residencia.core.domain.UserRole;
import com.odrcom.residencia.core.exception.AccountConflictException;
import com.odrcom.residencia.core.port.UserRepository;

@Service
public class AccountService {
  private final UserRepository repository;
  private final PasswordEncoder passwordEncoder;

  public AccountService(UserRepository repository, PasswordEncoder passwordEncoder) {
    this.repository = repository;
    this.passwordEncoder = passwordEncoder;
  }

  public User registerConsumer(String name, String email, String password) {
    String normalizedEmail = normalizeEmail(email);
    if (repository.findByEmail(normalizedEmail).isPresent()) {
      throw new AccountConflictException();
    }
    Instant now = Instant.now();
    User user = new User();
    user.setId(UUID.randomUUID());
    user.setName(name.strip());
    user.setEmail(normalizedEmail);
    user.setPasswordHash(passwordEncoder.encode(password));
    // Public registration must never accept a role supplied by the client.
    user.setRole(UserRole.CONSUMER);
    user.setEnabled(true);
    user.setCreatedAt(now);
    user.setUpdatedAt(now);
    try {
      return repository.save(user);
    } catch (DuplicateKeyException exception) {
      // The database constraint also covers concurrent registration requests.
      throw new AccountConflictException();
    } catch (DbActionExecutionException exception) {
      // Spring Data JDBC wraps failures from aggregate insert actions.
      for (Throwable cause = exception.getCause(); cause != null; cause = cause.getCause()) {
        if (cause instanceof DuplicateKeyException) {
          throw new AccountConflictException();
        }
      }
      throw exception;
    }
  }

  public static String normalizeEmail(String email) {
    return email.strip().toLowerCase(Locale.ROOT);
  }
}
