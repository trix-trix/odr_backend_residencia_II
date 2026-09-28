package com.odrcom.residencia.adapters.storage;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

import com.odrcom.residencia.core.port.StoragePort;

/**
 * Stores attachments as files under one root directory.
 *
 * <p>For development and single-host installations. Each object is written to
 * a temporary file beside its destination and moved into place only once all
 * its bytes are on disk, so a reader never sees half a file and a failed write
 * leaves nothing behind.
 *
 * <p>Keys come from the application, but a key is still checked twice before
 * it touches the filesystem: once against the shape the application generates,
 * and once by resolving it and confirming the result is inside the root.
 */
public class LocalFileStorage implements StoragePort {
  private final Path root;

  public LocalFileStorage(Path root) {
    try {
      this.root = Files.createDirectories(root.toAbsolutePath().normalize()).toRealPath();
    } catch (IOException exception) {
      throw new UncheckedIOException("Cannot create the attachment directory " + root, exception);
    }
  }

  public Path root() {
    return root;
  }

  @Override
  public void put(String key, InputStream content, long size, String contentType) {
    Path target = resolve(key);
    Path temporary = null;
    try {
      Files.createDirectories(target.getParent());
      if (Files.exists(target)) {
        throw new StorageException("An object already exists under " + key);
      }
      temporary = Files.createTempFile(target.getParent(), ".upload-", ".part");
      long written = BoundedCopy.toFile(content, temporary, size);
      if (written != size) {
        throw new StorageException("Expected " + size + " bytes for " + key + " but read " + written);
      }
      move(temporary, target);
      temporary = null;
    } catch (FileAlreadyExistsException exception) {
      throw new StorageException("An object already exists under " + key, exception);
    } catch (IOException exception) {
      throw new StorageException("Could not store " + key, exception);
    } finally {
      deleteQuietly(temporary);
    }
  }

  @Override
  public InputStream open(String key) {
    try {
      return Files.newInputStream(resolve(key));
    } catch (NoSuchFileException exception) {
      throw new StorageException("No object under " + key, exception);
    } catch (IOException exception) {
      throw new StorageException("Could not open " + key, exception);
    }
  }

  @Override
  public void delete(String key) {
    try {
      Files.deleteIfExists(resolve(key));
    } catch (IOException exception) {
      throw new StorageException("Could not delete " + key, exception);
    }
  }

  @Override
  public boolean exists(String key) {
    return Files.isRegularFile(resolve(key));
  }

  private Path resolve(String key) {
    Path resolved = root.resolve(StorageKeys.requireValid(key)).normalize();
    if (!resolved.startsWith(root) || resolved.equals(root)) {
      throw new StorageException("Refusing storage key outside the root");
    }
    return resolved;
  }

  private static void move(Path from, Path to) throws IOException {
    try {
      Files.move(from, to, StandardCopyOption.ATOMIC_MOVE);
    } catch (AtomicMoveNotSupportedException exception) {
      // Same directory, so this only happens on unusual filesystems; without
      // REPLACE_EXISTING the move still refuses to overwrite.
      Files.move(from, to);
    }
  }

  private static void deleteQuietly(Path path) {
    if (path == null) {
      return;
    }
    try {
      Files.deleteIfExists(path);
    } catch (IOException ignored) {
      // A leftover .part file is inert: no key resolves to it.
    }
  }
}
