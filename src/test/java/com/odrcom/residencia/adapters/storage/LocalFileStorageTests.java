package com.odrcom.residencia.adapters.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.odrcom.residencia.core.port.StoragePort.StorageException;

class LocalFileStorageTests {
  @TempDir
  Path root;

  @Test
  void storesReadsAndDeletesAnObject() throws IOException {
    LocalFileStorage storage = new LocalFileStorage(root);
    byte[] content = "conteúdo".getBytes(StandardCharsets.UTF_8);

    storage.put("tickets/abc/def", new ByteArrayInputStream(content), content.length, "text/plain");

    assertThat(storage.exists("tickets/abc/def")).isTrue();
    try (InputStream in = storage.open("tickets/abc/def")) {
      assertThat(in.readAllBytes()).isEqualTo(content);
    }
    storage.delete("tickets/abc/def");
    assertThat(storage.exists("tickets/abc/def")).isFalse();
    storage.delete("tickets/abc/def");
  }

  @Test
  void aStreamOfTheWrongLengthLeavesNothingBehind() throws IOException {
    LocalFileStorage storage = new LocalFileStorage(root);

    assertThatThrownBy(() -> storage.put("tickets/a/short", stream(10), 11, "x"))
        .isInstanceOf(StorageException.class);
    assertThatThrownBy(() -> storage.put("tickets/a/long", stream(12), 11, "x"))
        .isInstanceOf(StorageException.class);

    assertThat(storage.exists("tickets/a/short")).isFalse();
    assertThat(storage.exists("tickets/a/long")).isFalse();
    try (Stream<Path> files = Files.walk(root)) {
      assertThat(files.filter(Files::isRegularFile)).isEmpty();
    }
  }

  @Test
  void refusesKeysThatCouldEscapeTheRoot() {
    LocalFileStorage storage = new LocalFileStorage(root);

    for (String key : new String[] {"../outside", "tickets/../../outside", "/etc/passwd",
        "tickets//x", "tickets/x/", "Tickets/X", "tickets/.upload-1.part", "", "tickets\\x"}) {
      assertThatThrownBy(() -> storage.open(key)).as(key).isInstanceOf(StorageException.class);
      assertThatThrownBy(() -> storage.put(key, stream(1), 1, "x")).as(key)
          .isInstanceOf(StorageException.class);
    }
    assertThatThrownBy(() -> storage.open(null)).isInstanceOf(StorageException.class);
  }

  @Test
  void openingAMissingObjectIsAStorageFailure() {
    LocalFileStorage storage = new LocalFileStorage(root);

    assertThatThrownBy(() -> storage.open("tickets/missing")).isInstanceOf(StorageException.class);
  }

  @Test
  void neverReplacesAnExistingObject() throws IOException {
    LocalFileStorage storage = new LocalFileStorage(root);
    storage.put("tickets/a/b", stream(3), 3, "x");

    assertThatThrownBy(() -> storage.put("tickets/a/b", stream(5), 5, "x"))
        .isInstanceOf(StorageException.class);
    try (InputStream in = storage.open("tickets/a/b")) {
      assertThat(in.readAllBytes()).hasSize(3);
    }
  }

  private static InputStream stream(int length) {
    return new ByteArrayInputStream(new byte[length]);
  }
}
