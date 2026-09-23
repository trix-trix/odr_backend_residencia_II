package com.odrcom.residencia.core.domain;

import java.security.SecureRandom;

/**
 * The "código de acompanhamento" a consumer is given when they file a ticket.
 *
 * <p>This is an <strong>identifier, not a credential</strong>. It is stored in
 * the clear and is meant to be read aloud, written down and typed back in, so
 * it deliberately carries far less entropy than an {@link AccessKey} and is not
 * hashed. Anyone holding it can name a ticket; that must not be enough to read
 * one. The endpoint that serves anonymous lookup therefore still has to decide
 * what it pairs the code with, and that decision is open — see TODO.
 *
 * <p>The alphabet excludes I, L, O, U and the digits 0 and 1, so a code cannot
 * be mistranscribed between characters that look alike, and it is grouped for
 * legibility.
 */
public final class TrackingCode {
  /** Crockford-style alphabet without the letters digits are confused with. */
  private static final char[] ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ".toCharArray();
  private static final SecureRandom RANDOM = new SecureRandom();
  private static final String SEPARATOR = "-";
  private static final int GROUPS = 3;
  private static final int GROUP_LENGTH = 4;

  private TrackingCode() {
  }

  /** Mints a code in the form {@code XXXX-XXXX-XXXX}. */
  public static String generate() {
    StringBuilder code = new StringBuilder(GROUPS * GROUP_LENGTH + GROUPS - 1);
    for (int group = 0; group < GROUPS; group++) {
      if (group > 0) {
        code.append(SEPARATOR);
      }
      for (int character = 0; character < GROUP_LENGTH; character++) {
        code.append(ALPHABET[RANDOM.nextInt(ALPHABET.length)]);
      }
    }
    return code.toString();
  }

  /** Whether a presented string has the shape this class mints. */
  public static boolean isWellFormed(String presented) {
    if (presented == null) {
      return false;
    }
    String[] groups = presented.split(SEPARATOR, -1);
    if (groups.length != GROUPS) {
      return false;
    }
    for (String group : groups) {
      if (group.length() != GROUP_LENGTH) {
        return false;
      }
      for (char character : group.toCharArray()) {
        if (indexOf(character) < 0) {
          return false;
        }
      }
    }
    return true;
  }

  private static int indexOf(char character) {
    for (int index = 0; index < ALPHABET.length; index++) {
      if (ALPHABET[index] == character) {
        return index;
      }
    }
    return -1;
  }
}
