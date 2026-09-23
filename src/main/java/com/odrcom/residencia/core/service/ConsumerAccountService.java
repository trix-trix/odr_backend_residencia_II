package com.odrcom.residencia.core.service;

import java.time.Instant;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.relational.core.conversion.DbActionExecutionException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import com.odrcom.residencia.core.domain.AccessKey;
import com.odrcom.residencia.core.domain.Consumer;
import com.odrcom.residencia.core.exception.AccountConflictException;
import com.odrcom.residencia.core.port.ConsumerRepository;

@Service
public class ConsumerAccountService {
  private final ConsumerRepository consumers;
  private final PasswordEncoder passwordEncoder;

  public ConsumerAccountService(ConsumerRepository consumers, PasswordEncoder passwordEncoder) {
    this.consumers = consumers;
    this.passwordEncoder = passwordEncoder;
  }

  /** Creates an identified consumer who signs in with email and password. */
  public Consumer register(String name, String email, String password) {
    String normalizedEmail = normalizeEmail(email);
    if (consumers.findByEmail(normalizedEmail).isPresent()) {
      throw new AccountConflictException();
    }
    Instant now = Instant.now();
    Consumer consumer = newConsumer(now);
    consumer.setName(name.strip());
    consumer.setEmail(normalizedEmail);
    consumer.setPasswordHash(passwordEncoder.encode(password));
    return save(consumer);
  }

  /**
   * Creates a consumer carrying no identifying detail at all.
   *
   * <p>The returned key is the only copy; only its hash is stored, so it must
   * be shown to the consumer in the response that triggered this and cannot be
   * reissued afterwards.
   */
  public AnonymousRegistration registerAnonymous() {
    AccessKey key = AccessKey.generate();
    Consumer consumer = newConsumer(Instant.now());
    consumer.setAccessKey(key);
    return new AnonymousRegistration(save(consumer), key);
  }

  /**
   * Resolves a presented access key.
   *
   * <p>A malformed key, an unknown selector and a wrong verifier are all
   * reported the same way, so a caller learns nothing about which keys exist.
   */
  public Optional<Consumer> authenticateWithKey(String presentedKey) {
    return AccessKey.parse(presentedKey)
        .flatMap(key -> consumers.findByKeySelector(key.selector())
            .filter(consumer -> consumer.matchesAccessKey(key)))
        .filter(Consumer::isEnabled);
  }

  private Consumer newConsumer(Instant now) {
    Consumer consumer = new Consumer();
    consumer.setId(UUID.randomUUID());
    consumer.setEnabled(true);
    consumer.setCreatedAt(now);
    consumer.setUpdatedAt(now);
    return consumer;
  }

  private Consumer save(Consumer consumer) {
    try {
      return consumers.save(consumer);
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
