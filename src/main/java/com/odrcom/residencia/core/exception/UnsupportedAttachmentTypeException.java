package com.odrcom.residencia.core.exception;

/** The bytes are not one of the file types this installation accepts. */
public class UnsupportedAttachmentTypeException extends RuntimeException {
  public UnsupportedAttachmentTypeException() {
    super("This file type is not accepted");
  }
}
