/**
 * What services throw. The HTTP adapter maps each to a status; nothing here
 * knows about HTTP.
 */

/**
 * Missing, or not readable by the caller. Someone who may not read a record is
 * told it does not exist, so its existence is never disclosed.
 */
export class NotFoundError extends Error {
  override readonly name = 'NotFoundError';
}

/**
 * The caller may see the record but not do this to it. Only for records the
 * caller can already read; otherwise it is a NotFoundError.
 */
export class ForbiddenError extends Error {
  override readonly name = 'ForbiddenError';
}

/**
 * Well formed and permitted, but the record's current state refuses it: a
 * closed chamado, or one already holding as many files as it may.
 */
export class ConflictError extends Error {
  override readonly name = 'ConflictError';
}

export class AccountConflictError extends ConflictError {
  constructor() {
    super('An account with this email already exists');
  }
}

/**
 * Credentials were wrong, or the account is disabled. Every cause reports the
 * same message, so nothing reveals which accounts or keys exist.
 */
export class InvalidCredentialsError extends Error {
  override readonly name = 'InvalidCredentialsError';

  constructor() {
    super('Invalid email or password');
  }
}

/** The upload is malformed: empty, or not the size it claimed to be. */
export class InvalidAttachmentError extends Error {
  override readonly name = 'InvalidAttachmentError';
}

/** One file is larger than a single attachment may be. */
export class AttachmentTooLargeError extends Error {
  override readonly name = 'AttachmentTooLargeError';

  constructor(maxFileBytes: number) {
    super(`A file may not exceed ${maxFileBytes} bytes`);
  }
}

/** The bytes are not one of the file types this installation accepts. */
export class UnsupportedAttachmentTypeError extends Error {
  override readonly name = 'UnsupportedAttachmentTypeError';

  constructor() {
    super('This file type is not accepted');
  }
}

/**
 * The attachment store could not do what was asked. Never shown to a client as
 * is: its message may name paths or buckets.
 */
export class StorageError extends Error {
  override readonly name = 'StorageError';
}
