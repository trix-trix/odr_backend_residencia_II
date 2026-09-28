package com.odrcom.residencia.adapters.security;

import java.io.Serial;
import java.io.Serializable;
import java.util.Collection;
import java.util.EnumSet;
import java.util.Set;
import java.util.UUID;

import org.springframework.security.core.CredentialsContainer;
import org.springframework.security.core.GrantedAuthority;

import com.odrcom.residencia.core.domain.AccessScope;
import com.odrcom.residencia.core.domain.Actor;
import com.odrcom.residencia.core.domain.ActorKind;
import com.odrcom.residencia.core.domain.Consumer;
import com.odrcom.residencia.core.domain.Permission;

/**
 * An authenticated consumer, identified or anonymous.
 *
 * <p>Capabilities come from {@link Consumer#PERMISSIONS} rather than the role
 * table, so no administrator edit can widen them.
 */
public final class ConsumerPrincipal implements AccountPrincipal, CredentialsContainer, Serializable {
  @Serial
  private static final long serialVersionUID = 1L;

  private final UUID id;
  private final String displayName;
  private final String username;
  private String passwordHash;
  private final boolean anonymous;
  private final boolean enabled;
  private final Collection<GrantedAuthority> authorities;

  public ConsumerPrincipal(Consumer consumer) {
    this.id = consumer.getId();
    this.displayName = consumer.getName();
    // An anonymous consumer has no email, so the stable id stands in as the
    // username Spring Security requires.
    this.username = consumer.getEmail() != null ? consumer.getEmail() : consumer.getId().toString();
    this.passwordHash = consumer.getPasswordHash();
    this.anonymous = consumer.isAnonymous();
    this.enabled = consumer.isEnabled();
    this.authorities = AccountPrincipal.authorities("CONSUMER", Consumer.PERMISSIONS);
  }

  /** Whether this consumer carries no identifying detail. */
  public boolean isAnonymous() {
    return anonymous;
  }

  @Override
  public UUID getId() {
    return id;
  }

  @Override
  public String getDisplayName() {
    return displayName;
  }

  @Override
  public AccessScope getScope() {
    return AccessScope.SELF;
  }

  @Override
  public Set<Permission> getPermissions() {
    return EnumSet.copyOf(Consumer.PERMISSIONS);
  }

  @Override
  public Actor toActor() {
    return new Actor(ActorKind.CONSUMER, id, AccessScope.SELF, Consumer.PERMISSIONS, null);
  }

  @Override
  public Collection<? extends GrantedAuthority> getAuthorities() {
    return authorities;
  }

  @Override
  public String getPassword() {
    return passwordHash;
  }

  @Override
  public String getUsername() {
    return username;
  }

  @Override
  public boolean isEnabled() {
    return enabled;
  }

  /** Clears the hash before the principal is serialized into Redis. */
  @Override
  public void eraseCredentials() {
    this.passwordHash = null;
  }
}
