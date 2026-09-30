package com.odrcom.residencia.core.domain;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

class AttachmentFilenameTests {
  private final AttachmentMediaType png = AttachmentMediaType.PNG;

  @Test
  void theExtensionFollowsTheRecognisedTypeNotTheName() {
    assertThat(AttachmentFilename.sanitize("programa.exe", png)).isEqualTo("programa.exe.png");
  }

  @Test
  void pathSegmentsAreDropped() {
    assertThat(AttachmentFilename.sanitize("../../x.exe", png)).isEqualTo("x.exe.png");
    assertThat(AttachmentFilename.sanitize("C:\\Users\\joao\\doc.pdf", png))
            .doesNotContain("\\").doesNotContain("/").doesNotContain(":");
    assertThat(AttachmentFilename.sanitize("/etc/passwd", png)).doesNotContain("/");
  }

  @Test
  void aNameAlreadyEndingInTheRightExtensionIsNotDoubled() {
    assertThat(AttachmentFilename.sanitize("fatura.png", png)).isEqualTo("fatura.png");
    assertThat(AttachmentFilename.sanitize("FATURA.PNG", png)).isEqualTo("FATURA.png");
  }

  @Test
  void controlCharactersAreRemoved() {
    String cleaned = AttachmentFilename.sanitize("a\u0000b\r\nc.png", png);
    assertThat(cleaned).doesNotContain("\u0000").doesNotContain("\r").doesNotContain("\n");
  }

  @Test
  void bidiOverrideCharactersAreRemoved() {
    String cleaned = AttachmentFilename.sanitize("fatura\u202Egnp.exe", png);
    assertThat(cleaned).doesNotContain("\u202E").doesNotContain("\u202D")
            .doesNotContain("\u2067").doesNotContain("\u2066");
  }

  @Test
  void charactersWindowsReservesAreRemoved() {
    String cleaned = AttachmentFilename.sanitize("a<b>c:d\"e|f?g*h.png", png);
    assertThat(cleaned).doesNotContain("<").doesNotContain(">").doesNotContain(":")
            .doesNotContain("\"").doesNotContain("|").doesNotContain("?").doesNotContain("*");
  }

  @ParameterizedTest
  @EnumSource(AttachmentMediaType.class)
  void theFinishedNameIsAtMostOneHundredFiftyCharactersForEveryTypeAndKeepsItsExtension(
          AttachmentMediaType type) {
    String cleaned = AttachmentFilename.sanitize("a".repeat(300) + "." + type.extension(), type);

    assertThat(cleaned.length()).isEqualTo(150);
    assertThat(cleaned).endsWith("." + type.extension());
  }

  @Test
  void aNameJustInsideTheLimitIsKeptWhole() {
    String exact = "a".repeat(146) + ".png";
    assertThat(AttachmentFilename.sanitize(exact, png)).isEqualTo(exact);
  }

  @Test
  void aLongNameOfSupplementaryCharactersIsCutOnCodePointsWithoutBreakingAPair() {
    String cleaned = AttachmentFilename.sanitize("\uD83D\uDE00".repeat(300) + ".png", png);

    assertThat(cleaned.codePointCount(0, cleaned.length())).isLessThanOrEqualTo(150);
    assertThat(cleaned).endsWith(".png");
    // A cut through a surrogate pair would not survive a round trip through UTF-8.
    assertThat(new String(cleaned.getBytes(StandardCharsets.UTF_8), StandardCharsets.UTF_8))
            .isEqualTo(cleaned);
  }

  @Test
  void anEmptyOrMissingNameGetsADefaultWithTheRightExtension() {
    assertThat(AttachmentFilename.sanitize("", png)).isEqualTo("anexo.png");
    assertThat(AttachmentFilename.sanitize("   ", png)).isEqualTo("anexo.png");
    assertThat(AttachmentFilename.sanitize("../../", png)).isEqualTo("anexo.png");
    assertThat(AttachmentFilename.sanitize(null, png)).isEqualTo("anexo.png");
  }
}
