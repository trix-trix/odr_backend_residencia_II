package com.odrcom.residencia.core.domain;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Optional;

/**
 * The credential an anonymous consumer logs in with.
 *
 * <p>Split into a selector and a verifier because the stored form must be
 * hashed and still be findable: a per-row salted hash cannot be looked up
 * without scanning the table and hashing every row. The selector is stored in
 * the clear and indexed, and only the verifier is hashed.
 *
 * <p>The verifier carries 256 bits from a {@link SecureRandom}, so there is no
 * offline guessing attack for a slow KDF to defend against. A single SHA-256 is
 * the right cost here; PBKDF2 exists for low-entropy passwords a person chose.
 *
 * <p>There is no recovery: an anonymous consumer who loses this key loses
 * access to their calls, because no contact detail is attached to reset it.
 */
public record AccessKey(String selector, String verifier) {
  /** Separates the two halves in the presented key. */
  public static final String SEPARATOR = ".";

  private static final SecureRandom RANDOM = new SecureRandom();
  private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();
  private static final int SELECTOR_BYTES = 9;
  private static final int VERIFIER_BYTES = 32;

  public AccessKey {
    if (selector == null || selector.isBlank() || verifier == null || verifier.isBlank()) {
      throw new IllegalArgumentException("Access key halves must both be present");
    }
  }

  /** Mints a new key. The caller must show it once and keep only the hash. */
  public static AccessKey generate() {
    return new AccessKey(randomToken(SELECTOR_BYTES), randomToken(VERIFIER_BYTES));
  }

  /**
   * Parses a presented key. Returns empty for anything malformed, so a caller
   * cannot accidentally treat a partial key as a valid selector.
   */
  public static Optional<AccessKey> parse(String presented) {
    if (presented == null) {
      return Optional.empty();
    }
    int separator = presented.indexOf(SEPARATOR);
    if (separator <= 0 || separator == presented.length() - 1) {
      return Optional.empty();
    }
    String selector = presented.substring(0, separator);
    String verifier = presented.substring(separator + SEPARATOR.length());
    if (verifier.contains(SEPARATOR)) {
      return Optional.empty();
    }
    return Optional.of(new AccessKey(selector, verifier));
  }

  /** The single string handed to the consumer. */
  public String presented() {
    return selector + SEPARATOR + verifier;
  }

  /** The value stored in {@code consumer.key_verifier_hash}. */
  public String verifierHash() {
    return ENCODER.encodeToString(sha256(verifier));
  }

  /**
   * Compares against a stored hash in constant time, so a mismatch reveals
   * nothing about how much of the verifier was correct.
   */
  public boolean matches(String storedVerifierHash) {
    if (storedVerifierHash == null) {
      return false;
    }
    return MessageDigest.isEqual(
        verifierHash().getBytes(StandardCharsets.UTF_8),
        storedVerifierHash.getBytes(StandardCharsets.UTF_8));
  }

  private static String randomToken(int bytes) {
    byte[] material = new byte[bytes];
    RANDOM.nextBytes(material);
    return ENCODER.encodeToString(material);
  }

  private static byte[] sha256(String value) {
    try {
      return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
    } catch (NoSuchAlgorithmException exception) {
      throw new IllegalStateException("SHA-256 is required by every JVM", exception);
    }
  }
}
