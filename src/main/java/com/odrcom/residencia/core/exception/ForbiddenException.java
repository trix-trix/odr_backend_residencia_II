package com.odrcom.residencia.core.exception;

/**
 * The caller may see the resource but not do this to it.
 *
 * <p>Only for resources the caller can already read. Someone who may not read
 * a chamado at all is told it does not exist, so this never confirms that a
 * record they have no claim on is there.
 */
public class ForbiddenException extends RuntimeException {
  public ForbiddenException(String message) {
    super(message);
  }
}
