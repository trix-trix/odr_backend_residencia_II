package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import lombok.*;

/**
 * Someone who raises and follows calls.
 *
 * <p>
 * Consumers are kept apart from {@link Employee} because they may be
 * anonymous: every identity field is nullable, and an anonymous consumer holds
 * only an {@link AccessKey}. Identified consumers use email and password.
 *
 * <p>
 * Consumers deliberately do not reference {@link Role}. Their capabilities
 * are fixed by the product, so no administrator edit to the role table can ever
 * grant a consumer a staff capability.
 */
@Getter
@Setter
@Table("consumer")
public class Consumer {
  /** Fixed capabilities of every consumer, identified or not. */
  public static final Set<Permission> PERMISSIONS = Set.of(
      Permission.TICKET_SUBMIT,
      Permission.TICKET_VIEW_OWN,
      Permission.TICKET_REPLY,
      Permission.SURVEY_RESPOND);

  @Id
  private UUID id;
  @Version
  private Long version;
  private String name;
  private String cpf;
  private String email;
  private String phone;
  /** PBKDF2 hash; null for an anonymous consumer. */
  private String passwordHash;
  /** Indexed lookup half of the access key; null for an identified consumer. */
  private String keySelector;
  /** SHA-256 of the key's verifier half. */
  private String keyVerifierHash;
  private boolean enabled;
  private Instant createdAt;
  private Instant updatedAt;

  /** Whether this consumer carries no identifying detail at all. */
  public boolean isAnonymous() {
    return email == null && cpf == null && name == null;
  }

  public boolean hasPasswordCredential() {
    return email != null && passwordHash != null;
  }

  public boolean hasKeyCredential() {
    return keySelector != null && keyVerifierHash != null;
  }

  /** Stores a freshly minted key, keeping only the hash of its verifier. */
  public void setAccessKey(AccessKey key) {
    this.keySelector = key.selector();
    this.keyVerifierHash = key.verifierHash();
  }

  /** Whether a presented key matches the stored one. */
  public boolean matchesAccessKey(AccessKey presented) {
    return hasKeyCredential()
        && keySelector.equals(presented.selector())
        && presented.matches(keyVerifierHash);
  }
}
