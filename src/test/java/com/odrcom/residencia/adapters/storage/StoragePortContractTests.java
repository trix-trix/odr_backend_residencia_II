package com.odrcom.residencia.adapters.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.Test;

import com.odrcom.residencia.core.port.StoragePort;
import com.odrcom.residencia.core.port.StoragePort.StorageException;

/**
 * What every {@link StoragePort} must do, whatever holds the bytes. Each
 * adapter's test extends this, so an adapter cannot pass by being lenient
 * where another is strict.
 */
abstract class StoragePortContractTests {
  /** The adapter under test, empty of anything {@link #key} could name. */
  abstract StoragePort storage();

  /** A well-formed key, unique to this test run so stores that outlive it stay clean. */
  abstract String key(String suffix);

  @Test
  void storesReadsAndDeletesAnObject() throws IOException {
    byte[] content = "conteúdo".getBytes(StandardCharsets.UTF_8);
    String key = key("stored");

    storage().put(key, new ByteArrayInputStream(content), content.length, "text/plain");

    assertThat(storage().exists(key)).isTrue();
    try (InputStream in = storage().open(key)) {
      assertThat(in.readAllBytes()).isEqualTo(content);
    }
    storage().delete(key);
    assertThat(storage().exists(key)).isFalse();
    // Deleting what is not there is not an error.
    storage().delete(key);
  }

  @Test
  void aStreamOfTheWrongLengthStoresNothing() {
    assertThatThrownBy(() -> storage().put(key("short"), stream(10), 11, "x"))
        .isInstanceOf(StorageException.class);
    assertThatThrownBy(() -> storage().put(key("long"), stream(12), 11, "x"))
        .isInstanceOf(StorageException.class);

    assertThat(storage().exists(key("short"))).isFalse();
    assertThat(storage().exists(key("long"))).isFalse();
  }

  @Test
  void neverReplacesAnExistingObject() throws IOException {
    String key = key("once");
    storage().put(key, stream(3), 3, "x");

    assertThatThrownBy(() -> storage().put(key, stream(5), 5, "x"))
        .isInstanceOf(StorageException.class);
    try (InputStream in = storage().open(key)) {
      assertThat(in.readAllBytes()).hasSize(3);
    }
  }

  @Test
  void aMissingObjectIsAbsentAndCannotBeOpened() {
    assertThat(storage().exists(key("missing"))).isFalse();
    assertThatThrownBy(() -> storage().open(key("missing"))).isInstanceOf(StorageException.class);
  }

  @Test
  void refusesKeysOfAnyOtherShape() {
    for (String key : new String[] {"../outside", "tickets/../../outside", "/etc/passwd",
        "tickets//x", "tickets/x/", "Tickets/X", "tickets/.upload-1.part", "", "tickets\\x"}) {
      assertThatThrownBy(() -> storage().open(key)).as(key).isInstanceOf(StorageException.class);
      assertThatThrownBy(() -> storage().exists(key)).as(key).isInstanceOf(StorageException.class);
      assertThatThrownBy(() -> storage().delete(key)).as(key).isInstanceOf(StorageException.class);
      assertThatThrownBy(() -> storage().put(key, stream(1), 1, "x")).as(key)
          .isInstanceOf(StorageException.class);
    }
    assertThatThrownBy(() -> storage().open(null)).isInstanceOf(StorageException.class);
  }

  static InputStream stream(int length) {
    return new ByteArrayInputStream(new byte[length]);
  }
}
