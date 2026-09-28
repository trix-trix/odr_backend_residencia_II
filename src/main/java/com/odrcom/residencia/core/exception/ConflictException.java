package com.odrcom.residencia.core.exception;

/**
 * The request is well formed and the caller may make it, but the record's
 * current state refuses it: a closed chamado, or one already holding as many
 * files as it may.
 */
public class ConflictException extends RuntimeException {
  public ConflictException(String message) {
    super(message);
  }
}
