package com.odrcom.residencia.core.domain;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class AttachmentFilenameTests {
  @Test
  void keepsAnOrdinaryNameWhoseExtensionMatches() {
    assertThat(AttachmentFilename.sanitize("Fatura de agosto.PDF", AttachmentMediaType.PDF))
        .isEqualTo("Fatura de agosto.pdf");
    assertThat(AttachmentFilename.sanitize("foto.jpeg", AttachmentMediaType.JPEG))
        .isEqualTo("foto.jpg");
  }

  @Test
  void dropsAnyPathTheClientSent() {
    assertThat(AttachmentFilename.sanitize("../../etc/passwd.png", AttachmentMediaType.PNG))
        .isEqualTo("passwd.png");
    assertThat(AttachmentFilename.sanitize("C:\\Users\\ana\\recibo.pdf", AttachmentMediaType.PDF))
        .isEqualTo("recibo.pdf");
  }

  @Test
  void theExtensionAlwaysAgreesWithTheRecognisedType() {
    assertThat(AttachmentFilename.sanitize("programa.exe", AttachmentMediaType.PNG))
        .isEqualTo("programa.exe.png");
    assertThat(AttachmentFilename.sanitize("sem extensao", AttachmentMediaType.PDF))
        .isEqualTo("sem extensao.pdf");
  }

  @Test
  void removesCharactersThatDisguiseOrBreakAName() {
    // U+202E reverses the display order, so this would show as "fotoexe.png".
    assertThat(AttachmentFilename.sanitize("foto\u202Egnp.exe", AttachmentMediaType.PNG))
        .isEqualTo("fotognp.exe.png");
    assertThat(AttachmentFilename.sanitize("a\u0000b\r\nc<>:\"|?*.png", AttachmentMediaType.PNG))
        .isEqualTo("ab c.png");
    assertThat(AttachmentFilename.sanitize("  muitos\t\tespaços  .png", AttachmentMediaType.PNG))
        .isEqualTo("muitos espaços.png");
  }

  @Test
  void hiddenOrEmptyNamesFallBackToAPlainOne() {
    assertThat(AttachmentFilename.sanitize(".htaccess", AttachmentMediaType.PDF))
        .isEqualTo("htaccess.pdf");
    assertThat(AttachmentFilename.sanitize("...", AttachmentMediaType.PDF)).isEqualTo("anexo.pdf");
    assertThat(AttachmentFilename.sanitize(null, AttachmentMediaType.PDF)).isEqualTo("anexo.pdf");
    assertThat(AttachmentFilename.sanitize("\u202E\u200B", AttachmentMediaType.PNG))
        .isEqualTo("anexo.png");
  }

  @Test
  void longNamesAreCutWithoutSplittingACharacter() {
    String emoji = "\uD83D\uDCF7";
    String sanitized = AttachmentFilename.sanitize(emoji.repeat(400) + ".png", AttachmentMediaType.PNG);

    assertThat(sanitized).endsWith(".png");
    String base = sanitized.substring(0, sanitized.length() - ".png".length());
    assertThat(base.codePointCount(0, base.length())).isEqualTo(AttachmentFilename.MAX_BASE_LENGTH);
    assertThat(base).isEqualTo(emoji.repeat(AttachmentFilename.MAX_BASE_LENGTH));
  }

  @Test
  void composesDecomposedAccentsSoNamesCompareEqual() {
    assertThat(AttachmentFilename.sanitize("reclamac\u0327a\u0303o.pdf", AttachmentMediaType.PDF))
        .isEqualTo("reclamação.pdf");
  }
}
