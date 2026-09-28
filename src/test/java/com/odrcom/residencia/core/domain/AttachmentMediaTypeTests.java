package com.odrcom.residencia.core.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.Test;

class AttachmentMediaTypeTests {
  @Test
  void recognisesEachTypeFromItsLeadingBytes() {
    assertThat(AttachmentMediaType.sniff(bytes(0xFF, 0xD8, 0xFF, 0xE0, 0, 0x10)))
        .contains(AttachmentMediaType.JPEG);
    assertThat(AttachmentMediaType.sniff(bytes(0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n', 0)))
        .contains(AttachmentMediaType.PNG);
    assertThat(AttachmentMediaType.sniff(ascii("RIFF\u0000\u0000\u0000\u0000WEBPVP8 ")))
        .contains(AttachmentMediaType.WEBP);
    assertThat(AttachmentMediaType.sniff(ascii("%PDF-1.7\n")))
        .contains(AttachmentMediaType.PDF);
  }

  @Test
  void refusesWhatOnlyLooksLikeAnAllowedTypeOrScriptsItsViewer() {
    // A RIFF container that is not WebP: WAV, AVI.
    assertThat(AttachmentMediaType.sniff(ascii("RIFF\u0000\u0000\u0000\u0000WAVEfmt "))).isEmpty();
    // PDF readers tolerate a late header; this does not.
    assertThat(AttachmentMediaType.sniff(ascii("junk%PDF-1.7"))).isEmpty();
    assertThat(AttachmentMediaType.sniff(ascii("<svg xmlns=\"http://www.w3.org/2000/svg\">")))
        .isEmpty();
    assertThat(AttachmentMediaType.sniff(ascii("<!DOCTYPE html>"))).isEmpty();
    assertThat(AttachmentMediaType.sniff(bytes(0xFF, 0xD8))).isEmpty();
    assertThat(AttachmentMediaType.sniff(new byte[0])).isEmpty();
  }

  @Test
  void configurationNamesTypesByContentType() {
    assertThat(AttachmentMediaType.fromMimeType("IMAGE/PNG")).contains(AttachmentMediaType.PNG);
    assertThat(AttachmentMediaType.fromMimeType("image/svg+xml")).isEmpty();
  }

  private static byte[] bytes(int... values) {
    byte[] result = new byte[values.length];
    for (int index = 0; index < values.length; index++) {
      result[index] = (byte) values[index];
    }
    return result;
  }

  private static byte[] ascii(String text) {
    return text.getBytes(StandardCharsets.ISO_8859_1);
  }
}
