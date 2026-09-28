package com.odrcom.residencia.adapters.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.odrcom.residencia.core.port.StoragePort;
import com.odrcom.residencia.core.port.StoragePort.StorageException;

class LocalFileStorageTests extends StoragePortContractTests {
  @TempDir
  Path root;

  private LocalFileStorage storage;

  @BeforeEach
  void setUp() {
    storage = new LocalFileStorage(root);
  }

  @Override
  StoragePort storage() {
    return storage;
  }

  @Override
  String key(String suffix) {
    return "tickets/abc/" + suffix;
  }

  @Test
  void aFailedWriteLeavesNoTemporaryFileBehind() throws IOException {
    assertThatThrownBy(() -> storage.put(key("short"), stream(10), 11, "x"))
        .isInstanceOf(StorageException.class);

    try (Stream<Path> files = Files.walk(root)) {
      assertThat(files.filter(Files::isRegularFile)).isEmpty();
    }
  }
}
