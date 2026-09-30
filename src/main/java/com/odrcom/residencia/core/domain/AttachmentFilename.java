package com.odrcom.residencia.core.domain;

import java.text.Normalizer;

/**
 * Turns the filename an uploader supplied into one safe to store and to offer
 * back in a download.
 *
 * <p>The result is only ever a label. Storage keys are generated and never
 * derived from it, so sanitising here is not what keeps a file inside its
 * directory; it is what keeps a name from misleading the person who later saves
 * it. That means dropping any path the client sent, removing control and
 * formatting characters — including the bidirectional overrides that make
 * {@code "fotogpj.exe"} display as {@code "fotoexe.jpg"} — and making the
 * extension agree with the type the bytes were recognised as, so a PNG never
 * downloads as {@code .exe}.
 */
public final class AttachmentFilename {
  /** What a file is called when nothing usable survives. */
  public static final String FALLBACK = "anexo";

  /** Code points in the finished name, extension included; well inside the 255-character column. */
  public static final int MAX_LENGTH = 150;

  /** Reserved on Windows, where a consumer is likely to save the download. */
  private static final String RESERVED = "<>:\"/\\|?*";

  private AttachmentFilename() {
  }

  public static String sanitize(String supplied, AttachmentMediaType type) {
    String name = supplied == null ? "" : lastPathSegment(supplied);
    name = Normalizer.normalize(name, Normalizer.Form.NFC);
    name = stripUnsafeCharacters(name);
    name = trimDots(name);

    String base = name;
    int dot = name.lastIndexOf('.');
    if (dot > 0 && type.hasExtension(name.substring(dot + 1))) {
      base = name.substring(0, dot);
    }
    // The extension and its dot are reserved first, so the total never passes MAX_LENGTH.
    int maxBase = MAX_LENGTH - 1 - type.extension().length();
    base = trimDots(truncate(base, maxBase));
    if (base.isEmpty()) {
      base = FALLBACK;
    }
    return base + "." + type.extension();
  }

  private static String lastPathSegment(String name) {
    int separator = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
    return name.substring(separator + 1);
  }

  private static String stripUnsafeCharacters(String name) {
    StringBuilder kept = new StringBuilder(name.length());
    boolean pendingSpace = false;
    for (int offset = 0; offset < name.length(); ) {
      int codePoint = name.codePointAt(offset);
      offset += Character.charCount(codePoint);
      if (Character.isWhitespace(codePoint) || Character.isSpaceChar(codePoint)) {
        pendingSpace = kept.length() > 0;
        continue;
      }
      if (isUnsafe(codePoint)) {
        continue;
      }
      if (pendingSpace) {
        kept.append(' ');
        pendingSpace = false;
      }
      kept.appendCodePoint(codePoint);
    }
    return kept.toString();
  }

  private static boolean isUnsafe(int codePoint) {
    if (RESERVED.indexOf(codePoint) >= 0) {
      return true;
    }
    return switch (Character.getType(codePoint)) {
      case Character.CONTROL, Character.FORMAT, Character.SURROGATE, Character.PRIVATE_USE,
          Character.UNASSIGNED -> true;
      default -> false;
    };
  }

  /** Leading dots hide a file on Unix; trailing dots and spaces are dropped by Windows. */
  private static String trimDots(String name) {
    int start = 0;
    int end = name.length();
    while (start < end && (name.charAt(start) == '.' || name.charAt(start) == ' ')) {
      start++;
    }
    while (end > start && (name.charAt(end - 1) == '.' || name.charAt(end - 1) == ' ')) {
      end--;
    }
    return name.substring(start, end);
  }

  private static String truncate(String name, int maxCodePoints) {
    if (name.codePointCount(0, name.length()) <= maxCodePoints) {
      return name;
    }
    return name.substring(0, name.offsetByCodePoints(0, maxCodePoints));
  }
}
