package com.odrcom.residencia.core.domain;

import java.util.Arrays;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

/**
 * The file types an attachment may be, recognised from the bytes themselves.
 *
 * <p>The content type a client declares, and the extension in its filename, are
 * whatever the client chose to send, so neither decides anything here. A file
 * is accepted only when its leading bytes carry the signature of one of these
 * types, and the stored content type is the one recognised, never the one
 * declared.
 *
 * <p>The list is deliberately short. Every type added is a parser some viewer
 * will run on untrusted input, and types that can script the page that opens
 * them — HTML, SVG, XML — are excluded outright rather than configured off.
 */
public enum AttachmentMediaType {
  JPEG("image/jpeg", "jpg", Set.of("jpg", "jpeg"), new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF}),
  PNG("image/png", "png", Set.of("png"),
      new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'}),
  /** RIFF container whose form type is WEBP, checked in {@link #matches}. */
  WEBP("image/webp", "webp", Set.of("webp"), new byte[] {'R', 'I', 'F', 'F'}),
  /** Required at offset zero, stricter than readers that scan the first kilobyte. */
  PDF("application/pdf", "pdf", Set.of("pdf"), new byte[] {'%', 'P', 'D', 'F', '-'});

  /** How many leading bytes {@link #sniff} needs to tell every type apart. */
  public static final int SNIFF_LENGTH = 12;

  private static final byte[] WEBP_FORM = {'W', 'E', 'B', 'P'};

  private final String mimeType;
  private final String extension;
  private final Set<String> extensions;
  private final byte[] signature;

  AttachmentMediaType(String mimeType, String extension, Set<String> extensions, byte[] signature) {
    this.mimeType = mimeType;
    this.extension = extension;
    this.extensions = extensions;
    this.signature = signature;
  }

  /** The content type stored and served for this kind of file. */
  public String mimeType() {
    return mimeType;
  }

  /** The extension given to a filename that does not already carry one of ours. */
  public String extension() {
    return extension;
  }

  /** Whether a filename extension, compared case-insensitively, belongs to this type. */
  public boolean hasExtension(String candidate) {
    return extensions.contains(candidate.toLowerCase(Locale.ROOT));
  }

  /** Recognises a file from its first bytes; empty when it is none of these. */
  public static Optional<AttachmentMediaType> sniff(byte[] head) {
    return Arrays.stream(values()).filter(type -> type.matches(head)).findFirst();
  }

  /** Finds a type by its content type, as written in configuration or the database. */
  public static Optional<AttachmentMediaType> fromMimeType(String mimeType) {
    return Arrays.stream(values()).filter(type -> type.mimeType.equalsIgnoreCase(mimeType)).findFirst();
  }

  private boolean matches(byte[] head) {
    if (!startsWith(head, signature, 0)) {
      return false;
    }
    return this != WEBP || startsWith(head, WEBP_FORM, 8);
  }

  private static boolean startsWith(byte[] head, byte[] prefix, int offset) {
    if (head.length < offset + prefix.length) {
      return false;
    }
    for (int index = 0; index < prefix.length; index++) {
      if (head[offset + index] != prefix[index]) {
        return false;
      }
    }
    return true;
  }
}
