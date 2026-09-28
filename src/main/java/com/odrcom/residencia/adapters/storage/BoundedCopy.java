package com.odrcom.residencia.adapters.storage;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;

/** Copies a stream whose length was promised, to check that the promise held. */
final class BoundedCopy {
  private static final int BUFFER_SIZE = 64 * 1024;

  private BoundedCopy() {
  }

  /**
   * Copies at most one byte past {@code size}, which is enough to tell a stream
   * that is too long from one that fits, without reading an unbounded body.
   *
   * @return the bytes written; equal to {@code size} only when the stream held
   *     exactly that many
   */
  static long toFile(InputStream content, Path destination, long size) throws IOException {
    long written = 0;
    byte[] buffer = new byte[BUFFER_SIZE];
    try (OutputStream out = Files.newOutputStream(destination)) {
      int read;
      while (written <= size
          && (read = content.read(buffer, 0, (int) Math.min(buffer.length, size - written + 1))) != -1) {
        out.write(buffer, 0, read);
        written += read;
      }
    }
    return written;
  }
}
