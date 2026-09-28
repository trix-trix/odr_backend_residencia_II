package com.odrcom.residencia.core.exception;

/** One file is larger than a single attachment may be. */
public class AttachmentTooLargeException extends RuntimeException {
  public AttachmentTooLargeException(long maxFileBytes) {
    super("A file may not exceed " + maxFileBytes + " bytes");
  }
}
