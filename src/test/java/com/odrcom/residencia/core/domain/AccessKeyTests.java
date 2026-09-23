package com.odrcom.residencia.core.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashSet;
import java.util.Set;

import org.junit.jupiter.api.Test;

class AccessKeyTests {

  @Test
  void generatedKeysAreDistinctAndCarryBothHalves() {
    Set<String> seen = new HashSet<>();
    for (int i = 0; i < 200; i++) {
      AccessKey key = AccessKey.generate();
      assertThat(key.selector()).isNotBlank();
      assertThat(key.verifier()).isNotBlank();
      assertThat(key.presented()).isEqualTo(key.selector() + "." + key.verifier());
      assertThat(seen.add(key.presented())).as("keys must not repeat").isTrue();
    }
  }

  @Test
  void theStoredHashIsNotTheKey() {
    AccessKey key = AccessKey.generate();

    // What is persisted must not reveal what was handed out.
    assertThat(key.verifierHash()).isNotEqualTo(key.verifier());
    assertThat(key.presented()).doesNotContain(key.verifierHash());
    // The same verifier always hashes the same way, or lookup could not work.
    assertThat(key.verifierHash()).isEqualTo(key.verifierHash());
  }

  @Test
  void matchingAcceptsOnlyTheExactVerifier() {
    AccessKey key = AccessKey.generate();
    String stored = key.verifierHash();

    assertThat(key.matches(stored)).isTrue();
    assertThat(key.matches(null)).isFalse();
    assertThat(key.matches("")).isFalse();
    assertThat(new AccessKey(key.selector(), "wrong").matches(stored)).isFalse();
    // A key sharing the selector but not the verifier must not pass.
    assertThat(new AccessKey(key.selector(), AccessKey.generate().verifier()).matches(stored))
        .isFalse();
  }

  @Test
  void roundTripsThroughTheParsedForm() {
    AccessKey key = AccessKey.generate();
    assertThat(AccessKey.parse(key.presented())).contains(key);
  }

  @Test
  void malformedKeysAreRejectedRatherThanPartiallyAccepted() {
    // A bare selector must never be treated as a usable key.
    assertThat(AccessKey.parse("selector-only")).isEmpty();
    assertThat(AccessKey.parse(".verifier")).isEmpty();
    assertThat(AccessKey.parse("selector.")).isEmpty();
    assertThat(AccessKey.parse("a.b.c")).isEmpty();
    assertThat(AccessKey.parse("")).isEmpty();
    assertThat(AccessKey.parse(null)).isEmpty();
  }

  @Test
  void consumerStoresOnlyTheHashAndComparesBothHalves() {
    Consumer consumer = new Consumer();
    AccessKey key = AccessKey.generate();
    consumer.setAccessKey(key);

    assertThat(consumer.hasKeyCredential()).isTrue();
    assertThat(consumer.getKeySelector()).isEqualTo(key.selector());
    assertThat(consumer.getKeyVerifierHash()).isEqualTo(key.verifierHash());
    assertThat(consumer.getKeyVerifierHash()).isNotEqualTo(key.verifier());

    assertThat(consumer.matchesAccessKey(key)).isTrue();
    assertThat(consumer.matchesAccessKey(AccessKey.generate())).isFalse();
    // The selector must match too, so a verifier alone is not enough.
    assertThat(consumer.matchesAccessKey(new AccessKey("other", key.verifier()))).isFalse();
  }

  @Test
  void anAnonymousConsumerCarriesNoIdentity() {
    Consumer anonymous = new Consumer();
    anonymous.setAccessKey(AccessKey.generate());
    assertThat(anonymous.isAnonymous()).isTrue();
    assertThat(anonymous.hasPasswordCredential()).isFalse();

    Consumer identified = new Consumer();
    identified.setEmail("consumer@example.com");
    identified.setPasswordHash("{pbkdf2}hash");
    assertThat(identified.isAnonymous()).isFalse();
    assertThat(identified.hasPasswordCredential()).isTrue();
    assertThat(identified.hasKeyCredential()).isFalse();
  }
}
