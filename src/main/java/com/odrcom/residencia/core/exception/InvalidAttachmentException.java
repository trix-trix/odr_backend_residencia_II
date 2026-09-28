package com.odrcom.residencia.core.exception;

/** The upload is malformed: empty, or not the size it claimed to be. */
public class InvalidAttachmentException extends RuntimeException {
  public InvalidAttachmentException(String message) {
    super(message);
  }
}
