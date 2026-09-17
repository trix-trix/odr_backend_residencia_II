package com.odrcom.residencia.core.exception;

public class AccountConflictException extends RuntimeException {
  public AccountConflictException() {
    super("An account with this email already exists");
  }
}
