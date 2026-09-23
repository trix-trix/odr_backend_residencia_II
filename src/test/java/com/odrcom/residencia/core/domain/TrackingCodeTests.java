package com.odrcom.residencia.core.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashSet;
import java.util.Set;

import org.junit.jupiter.api.Test;

/**
 * The código de acompanhamento is transcribed by hand, so its shape matters as
 * much as its randomness.
 */
class TrackingCodeTests {
  @Test
  void isGroupedSoAPersonCanReadItBackOverThePhone() {
    String code = TrackingCode.generate();

    assertThat(code).matches("[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}");
  }

  @Test
  void excludesTheCharactersThatAreMistranscribedForEachOther() {
    // I/1, L/1, O/0 and U/V are the pairs a handwritten code loses.
    for (int attempt = 0; attempt < 500; attempt++) {
      assertThat(TrackingCode.generate()).doesNotContainAnyWhitespaces()
          .doesNotContain("I").doesNotContain("L").doesNotContain("O")
          .doesNotContain("U").doesNotContain("0").doesNotContain("1");
    }
  }

  @Test
  void doesNotRepeatItselfAcrossAReasonableNumberOfTickets() {
    Set<String> codes = new HashSet<>();
    for (int attempt = 0; attempt < 2_000; attempt++) {
      codes.add(TrackingCode.generate());
    }

    // Not a uniqueness guarantee: the unique index on ticket.tracking_code is.
    assertThat(codes).hasSize(2_000);
  }

  @Test
  void acceptsOnlyItsOwnShape() {
    assertThat(TrackingCode.isWellFormed(TrackingCode.generate())).isTrue();

    assertThat(TrackingCode.isWellFormed(null)).isFalse();
    assertThat(TrackingCode.isWellFormed("")).isFalse();
    assertThat(TrackingCode.isWellFormed("ABCD-EFGH")).isFalse();
    assertThat(TrackingCode.isWellFormed("ABCD-EFGH-JKMN-PQRS")).isFalse();
    assertThat(TrackingCode.isWellFormed("ABC-EFGH-JKMN")).isFalse();
    assertThat(TrackingCode.isWellFormed("abcd-efgh-jkmn")).isFalse();
    // Contains excluded characters, so it cannot be one this class minted.
    assertThat(TrackingCode.isWellFormed("ABCI-EFGH-JKMN")).isFalse();
    assertThat(TrackingCode.isWellFormed("ABC0-EFGH-JKMN")).isFalse();
  }
}
